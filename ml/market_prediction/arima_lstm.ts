import { CommodityPricePoint } from '../../frontend/src/types';

const LSTM_HIDDEN_SIZE = 4;
const LSTM_WINDOW = 8;
const LSTM_EPOCHS = 5;
const LSTM_LEARNING_RATE = 0.01;

interface GateParameters {
  inputWeights: number[][];
  recurrentWeights: number[][];
  bias: number[];
}

interface GateGradient {
  inputWeights: number[][];
  recurrentWeights: number[][];
  bias: number[];
}

interface LstmParameters {
  inputGate: GateParameters;
  forgetGate: GateParameters;
  outputGate: GateParameters;
  candidateGate: GateParameters;
  outputWeights: number[];
  outputBias: number;
}

interface LstmStep {
  input: number;
  previousHidden: number[];
  previousCell: number[];
  inputGate: number[];
  forgetGate: number[];
  outputGate: number[];
  candidate: number[];
  cell: number[];
  hidden: number[];
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, value))));
}

function initializeGate(random: () => number): GateParameters {
  const size = LSTM_HIDDEN_SIZE;
  const scale = 0.15;
  return {
    inputWeights: Array.from({ length: size }, () =>
      Array.from({ length: size }, () => (random() * 2 - 1) * scale),
    ),
    recurrentWeights: Array.from({ length: size }, () =>
      Array.from({ length: size }, () => (random() * 2 - 1) * scale),
    ),
    bias: Array.from({ length: size }, () => 0),
  };
}

function emptyGateGradient(): GateGradient {
  const size = LSTM_HIDDEN_SIZE;
  return {
    inputWeights: Array.from({ length: size }, () => Array.from({ length: size }, () => 0)),
    recurrentWeights: Array.from({ length: size }, () => Array.from({ length: size }, () => 0)),
    bias: Array.from({ length: size }, () => 0),
  };
}

function initializeLstm(seed: number): LstmParameters {
  const random = seededRandom(seed);
  return {
    inputGate: initializeGate(random),
    forgetGate: initializeGate(random),
    outputGate: initializeGate(random),
    candidateGate: initializeGate(random),
    outputWeights: Array.from(
      { length: LSTM_HIDDEN_SIZE },
      () => (random() * 2 - 1) * 0.15,
    ),
    outputBias: 0,
  };
}

function gateValue(
  parameters: GateParameters,
  input: number,
  previousHidden: number[],
  unit: number,
  activation: (value: number) => number,
): number {
  let value = parameters.inputWeights[unit][0] * input + parameters.bias[unit];
  for (let j = 0; j < LSTM_HIDDEN_SIZE; j++) {
    value += parameters.recurrentWeights[unit][j] * previousHidden[j];
  }
  return activation(value);
}

function forwardLstm(sequence: number[], parameters: LstmParameters): LstmStep[] {
  let hidden = Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);
  let cell = Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);
  const steps: LstmStep[] = [];

  for (const input of sequence) {
    const previousHidden = [...hidden];
    const previousCell = [...cell];
    const inputGate = Array.from({ length: LSTM_HIDDEN_SIZE }, (_, unit) =>
      gateValue(parameters.inputGate, input, previousHidden, unit, sigmoid),
    );
    const forgetGate = Array.from({ length: LSTM_HIDDEN_SIZE }, (_, unit) =>
      gateValue(parameters.forgetGate, input, previousHidden, unit, sigmoid),
    );
    const outputGate = Array.from({ length: LSTM_HIDDEN_SIZE }, (_, unit) =>
      gateValue(parameters.outputGate, input, previousHidden, unit, sigmoid),
    );
    const candidate = Array.from({ length: LSTM_HIDDEN_SIZE }, (_, unit) =>
      gateValue(parameters.candidateGate, input, previousHidden, unit, Math.tanh),
    );
    cell = cell.map(
      (_, unit) => forgetGate[unit] * previousCell[unit] + inputGate[unit] * candidate[unit],
    );
    hidden = cell.map((value, unit) => outputGate[unit] * Math.tanh(value));
    steps.push({
      input,
      previousHidden,
      previousCell,
      inputGate,
      forgetGate,
      outputGate,
      candidate,
      cell: [...cell],
      hidden: [...hidden],
    });
  }
  return steps;
}

function trainLstm(series: number[], seed: number): { parameters: LstmParameters; scale: number } {
  const differences = series.slice(1).map((value, index) => value - series[index]);
  const scale = Math.max(
    1,
    Math.sqrt(differences.reduce((sum, value) => sum + value * value, 0) / Math.max(1, differences.length)),
  );
  const normalized = differences.map((value) => Math.max(-4, Math.min(4, value / scale)));
  const parameters = initializeLstm(seed);
  if (normalized.length <= LSTM_WINDOW) return { parameters, scale };

  const samples = Array.from({ length: normalized.length - LSTM_WINDOW }, (_, index) => ({
    sequence: normalized.slice(index, index + LSTM_WINDOW),
    target: normalized[index + LSTM_WINDOW],
  }));
  const random = seededRandom(seed ^ 0x9e3779b9);

  for (let epoch = 0; epoch < LSTM_EPOCHS; epoch++) {
    for (let i = samples.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [samples[i], samples[j]] = [samples[j], samples[i]];
    }
    for (const sample of samples) {
      const steps = forwardLstm(sample.sequence, parameters);
      const lastHidden = steps.at(-1)?.hidden ?? Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);
      const prediction =
        parameters.outputWeights.reduce((sum, weight, i) => sum + weight * lastHidden[i], parameters.outputBias);
      const outputError = Math.max(-4, Math.min(4, prediction - sample.target));
      const hiddenErrors = parameters.outputWeights.map((weight) => outputError * weight);
      const outputWeightGradients = lastHidden.map(() => outputError);
      const gateGradients = new Map<GateParameters, GateGradient>(
        [
          parameters.inputGate,
          parameters.forgetGate,
          parameters.outputGate,
          parameters.candidateGate,
        ].map((gate) => [gate, emptyGateGradient()]),
      );

      let nextCellError = Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);
      for (let time = steps.length - 1; time >= 0; time--) {
        const step = steps[time];
        const previousHiddenError = Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);
        const previousCellError = Array.from({ length: LSTM_HIDDEN_SIZE }, () => 0);

        for (let unit = 0; unit < LSTM_HIDDEN_SIZE; unit++) {
          const tanhCell = Math.tanh(step.cell[unit]);
          const outputDelta =
            hiddenErrors[unit] * tanhCell * step.outputGate[unit] * (1 - step.outputGate[unit]);
          const cellError =
            hiddenErrors[unit] *
              step.outputGate[unit] *
              (1 - tanhCell * tanhCell) +
            nextCellError[unit];
          const inputDelta =
            cellError *
            step.candidate[unit] *
            step.inputGate[unit] *
            (1 - step.inputGate[unit]);
          const forgetDelta =
            cellError *
            step.previousCell[unit] *
            step.forgetGate[unit] *
            (1 - step.forgetGate[unit]);
          const candidateDelta =
            cellError *
            step.inputGate[unit] *
            (1 - step.candidate[unit] * step.candidate[unit]);
          const gateDeltas = [
            [parameters.inputGate, inputDelta],
            [parameters.forgetGate, forgetDelta],
            [parameters.outputGate, outputDelta],
            [parameters.candidateGate, candidateDelta],
          ] as const;

          for (const [gate, delta] of gateDeltas) {
            const gradient = gateGradients.get(gate);
            if (!gradient) throw new Error('Missing LSTM gate gradient');
            gradient.inputWeights[unit][0] += delta * step.input;
            gradient.bias[unit] += delta;
            for (let previous = 0; previous < LSTM_HIDDEN_SIZE; previous++) {
              previousHiddenError[previous] +=
                gate.recurrentWeights[unit][previous] * delta;
              gradient.recurrentWeights[unit][previous] += delta * step.previousHidden[previous];
            }
          }
          previousCellError[unit] = cellError * step.forgetGate[unit];
        }
        hiddenErrors.splice(0, hiddenErrors.length, ...previousHiddenError);
        nextCellError = previousCellError;
      }
      for (let unit = 0; unit < LSTM_HIDDEN_SIZE; unit++) {
        parameters.outputWeights[unit] -=
          LSTM_LEARNING_RATE * outputWeightGradients[unit] * lastHidden[unit];
      }
      parameters.outputBias -= LSTM_LEARNING_RATE * outputError;
      for (const [gate, gradient] of gateGradients) {
        for (let unit = 0; unit < LSTM_HIDDEN_SIZE; unit++) {
          gate.inputWeights[unit][0] -=
            LSTM_LEARNING_RATE * gradient.inputWeights[unit][0];
          gate.bias[unit] -= LSTM_LEARNING_RATE * gradient.bias[unit];
          for (let previous = 0; previous < LSTM_HIDDEN_SIZE; previous++) {
            gate.recurrentWeights[unit][previous] -=
              LSTM_LEARNING_RATE * gradient.recurrentWeights[unit][previous];
          }
        }
      }
    }
  }
  return { parameters, scale };
}

function fitLstm(series: number[], seed: number) {
  const { parameters, scale } = trainLstm(series, seed);
  const differences = series.slice(1).map((value, index) => value - series[index]);
  const normalized = differences.slice(-LSTM_WINDOW).map((value) => Math.max(-4, Math.min(4, value / scale)));
  while (normalized.length < LSTM_WINDOW) normalized.unshift(0);
  return { parameters, scale, window: normalized };
}

function predictLstmDifferences(state: ReturnType<typeof fitLstm>, horizon: number): number[] {
  const { parameters, scale } = state;
  const normalized = [...state.window];
  const predictions: number[] = [];
  for (let i = 0; i < horizon; i++) {
    const steps = forwardLstm(normalized, parameters);
    const lastHidden = steps.at(-1)?.hidden ?? [];
    const predicted = parameters.outputWeights.reduce(
      (sum, weight, index) => sum + weight * (lastHidden[index] ?? 0),
      parameters.outputBias,
    );
    const difference = Math.max(-4, Math.min(4, predicted)) * scale;
    predictions.push(difference);
    normalized.push(difference / scale);
    normalized.shift();
  }
  return predictions;
}

function fitArima(series: number[]) {
  const differences = series.slice(1).map((value, index) => value - series[index]);
  const drift = differences.reduce((sum, value) => sum + value, 0) / differences.length;
  let bestPhi = 0;
  let bestTheta = 0;
  let bestErrors: number[] = [];
  let bestError = Infinity;

  for (let phiStep = -8; phiStep <= 8; phiStep++) {
    for (let thetaStep = -8; thetaStep <= 8; thetaStep++) {
      const phi = phiStep / 10;
      const theta = thetaStep / 10;
      const errors = Array.from({ length: differences.length }, () => 0);
      let squaredError = 0;
      for (let i = 1; i < differences.length; i++) {
        const predicted =
          drift +
          phi * (differences[i - 1] - drift) +
          theta * errors[i - 1];
        errors[i] = differences[i] - predicted;
        squaredError += errors[i] * errors[i];
      }
      if (squaredError < bestError) {
        bestError = squaredError;
        bestPhi = phi;
        bestTheta = theta;
        bestErrors = errors;
      }
    }
  }

  return { drift, bestPhi, bestTheta, previousDifference: differences.at(-1) ?? 0,
    previousError: bestErrors.at(-1) ?? 0, price: series.at(-1)! };
}

function predictArima(state: ReturnType<typeof fitArima>, horizon: number) {
  const { drift, bestPhi, bestTheta } = state;
  let { previousDifference, previousError, price } = state;
  const forecast: number[] = [];
  for (let i = 0; i < horizon; i++) {
    const difference = drift + bestPhi * (previousDifference - drift) + bestTheta * previousError;
    price = Math.max(5, price + difference);
    forecast.push(Number(price.toFixed(1)));
    previousDifference = difference;
    previousError = 0;
  }
  return forecast;
}

export function computeArimaForecast(series: number[], horizon: number): number[] {
  if (series.length < 2) return Array(horizon).fill(series[0] ?? 0);
  return predictArima(fitArima(series), horizon);
}

// Keep each fit specific to its series and cutoff. A saved fit can be
// evaluated repeatedly without training again or reading any later prices.
export function fitHybrid(series: number[], seed = 41) {
  if (series.length < 12) throw new Error('Hybrid fitting requires at least 12 prices.');
  return { arima: fitArima(series), lstm: fitLstm(series, seed) };
}

export function computeArimaLstmForecast(
  history: CommodityPricePoint[],
  horizon: number,
  seed = 41,
): number[] {
  const series = history.map((point) => point.avgPrice);
  if (series.length < 12) return computeArimaForecast(series, horizon);
  return predictHybrid(fitHybrid(series, seed), horizon);
}

export function predictHybrid(state: ReturnType<typeof fitHybrid>, horizon: number) {
  const arimaForecast = predictArima(state.arima, horizon);
  const lstmDifferences = predictLstmDifferences(state.lstm, horizon);
  let price = state.arima.price;
  return arimaForecast.map((arimaPrice, index) => {
    const lstmPrice = Math.max(5, price + lstmDifferences[index]);
    const combinedPrice = (arimaPrice + lstmPrice) / 2;
    price = combinedPrice;
    return Number(combinedPrice.toFixed(1));
  });
}
