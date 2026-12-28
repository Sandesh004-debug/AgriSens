import arduinoFirmwareCode from '../../../wokwi/sketch.ino?raw';
import React, { useState } from 'react';
import {
  Cpu,
  Cloud,
  Database,
  Wifi,
  WifiOff,
  Layers,
  Radio,
  Zap,
  CheckCircle2,
  Terminal,
  Code2,
  Download,
  Copy,
  ArrowRight,
  FileCode,
  Check,
  Sparkles,
  Droplets,
  Thermometer,
  HardDrive,
} from 'lucide-react';
import { SoilTelemetryReading, AppUser } from '../types';
import { Language } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';

interface AwsIotIntegrationViewProps {
  lang: Language;
  selectedDistrict: string;
  onSelectDistrict: (districtKey: string) => void;
  onApplyTelemetryToCropPlan: (telemetry: SoilTelemetryReading, district: string) => void;
  currentUser?: AppUser | null;
  onOpenLoginModal?: () => void;
}

export const AwsIotIntegrationView: React.FC<AwsIotIntegrationViewProps> = ({
  lang,
  selectedDistrict,
  onSelectDistrict,
  onApplyTelemetryToCropPlan,
}) => {

  // Active sub-tab: 'architecture' | 'simulator' | 'edge-buffer' | 'iac' | 'firmware'
  const [activeTab, setActiveTab] = useState<'architecture' | 'simulator' | 'edge-buffer' | 'iac' | 'firmware'>('architecture');

  // Simulator telemetry controls
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [key, setKey] = useState('');
  const [simHumidity, setSimHumidity] = useState(64);
  const [publishError, setPublishError] = useState('');
  const [simN, setSimN] = useState<number>(85);
  const [simP, setSimP] = useState<number>(48);
  const [simK, setSimK] = useState<number>(42);
  const [simPh, setSimPh] = useState<number>(6.4);
  const [simMoisture, setSimMoisture] = useState<number>(72);
  const [simTemp, setSimTemp] = useState<number>(26.5);
  const [simBattery, setSimBattery] = useState<number>(95);

  // Simulation execution states
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [lastPublishedTime, setLastPublishedTime] = useState<string | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<boolean>(false);
  const [copySuccess, setCopySuccess] = useState<string | null>(null);

  // Terminal logs state
  const [terminalLogs, setTerminalLogs] = useState<Array<{ id: string; time: string; level: 'INFO' | 'SUCCESS' | 'WARN'; message: string }>>([
  ]);

  // Offline edge buffer simulator state
  const [isNetworkOffline, setIsNetworkOffline] = useState<boolean>(false);
  const [offlineBufferQueue, setOfflineBufferQueue] = useState<Array<{ timestamp: string; moisture: number; temp: number }>>([
    { timestamp: '10:00:00 AM', moisture: 71, temp: 25.8 },
    { timestamp: '10:15:00 AM', moisture: 70, temp: 26.1 },
    { timestamp: '10:30:00 AM', moisture: 68, temp: 26.4 },
  ]);

  // Selected architecture component for detail view
  const [selectedArchNode, setSelectedArchNode] = useState<string>('iot-core');

  const sample = {
    nitrogen: simN, phosphorus: simP, potassium: simK, ph: simPh,
    soilMoisture: simMoisture, soilTemperature: simTemp, batteryPct: simBattery, humidity: simHumidity,
  };

  const handlePublishTelemetry = async () => {
    setIsPublishing(true);
    setPublishSuccess(false);
    setPublishError('');
    try {
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(selectedNodeId) || !key) {
        throw new Error('Enter a registered simulator ID and device key.');
      }
      const response = await fetch('/api/iot/telemetry/' + selectedNodeId, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-iot-api-key': key.trim() },
        body: JSON.stringify({ ...sample, readingId: crypto.randomUUID(), source: 'simulator' }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Upload rejected.');
      const time = new Date(data.receivedAt).toLocaleTimeString();
      setLastPublishedTime(time);
      setPublishSuccess(true);
      setTerminalLogs(prev => [{ id: data.readingId, time, level: 'SUCCESS' as const,
        message: 'Saved ' + selectedNodeId + ' reading ' + data.readingId }, ...prev.slice(0, 8)]);
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCopyCode = (text: string, type: string) => {
    navigator.clipboard.writeText(text);
    setCopySuccess(type);
    setTimeout(() => setCopySuccess(null), 2000);
  };

  const handleDownloadIaC = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const cloudFormationYaml = `AWSTemplateFormatVersion: '2010-09-09'
Description: 'AgriSense IoT and Serverless Cloud Architecture - FYP Cloud Engineering'

Parameters:
  Environment:
    Type: String
    Default: 'production'
    AllowedValues: ['development', 'staging', 'production']

Resources:
  # 1. Amazon DynamoDB Table for Live Sensor Telemetry Hot Store
  AgriSenseSoilTelemetryTable:
    Type: AWS::DynamoDB::Table
    Properties:
      TableName: !Sub 'AgriSense_SoilTelemetry_\${Environment}'
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - AttributeName: deviceId
          AttributeType: S
        - AttributeName: timestamp
          AttributeType: S
      KeySchema:
        - AttributeName: deviceId
          KeyType: HASH
        - AttributeName: timestamp
          KeyType: RANGE
      TimeToLiveSpecification:
        AttributeName: ttl
        Enabled: true
      Tags:
        - Key: Project
          Value: AgriSense-Smart-Farming

  # 2. Amazon S3 Data Lake Bucket for Long-term Analytics & NDVI Imagery
  AgriSenseDataLakeBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Sub 'agrisense-data-lake-nepal-\${AWS::AccountId}'
      VersioningConfiguration:
        Status: Enabled
      BucketEncryption:
        ServerSideEncryptionConfiguration:
          - ServerSideEncryptionByDefault:
              SSEAlgorithm: AES256

  # 3. IAM Execution Role for Telemetry Processor Lambda
  AgriSenseLambdaExecutionRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: !Sub 'AgriSense-Lambda-Execution-Role-\${Environment}'
      AssumeRolePolicyDocument:
        Version: '2012-10-17'
        Statement:
          - Effect: Allow
            Principal:
              Service: lambda.amazonaws.com
            Action: sts:AssumeRole
      Policies:
        - PolicyName: AgriSenseDynamoDBAndS3Policy
          PolicyDocument:
            Version: '2012-10-17'
            Statement:
              - Effect: Allow
                Action:
                  - dynamodb:PutItem
                  - dynamodb:GetItem
                  - dynamodb:Query
                Resource: !GetAtt AgriSenseSoilTelemetryTable.Arn
              - Effect: Allow
                Action:
                  - s3:PutObject
                Resource: !Sub '\${AgriSenseDataLakeBucket.Arn}/*'
              - Effect: Allow
                Action:
                  - cloudwatch:PutMetricData
                Resource: '*'

  # 4. AWS Lambda Telemetry Processor Function
  AgriSenseTelemetryProcessorFunction:
    Type: AWS::Lambda::Function
    Properties:
      FunctionName: !Sub 'agrisense-telemetry-processor-\${Environment}'
      Runtime: nodejs20.x
      Handler: index.handler
      Role: !GetAtt AgriSenseLambdaExecutionRole.Arn
      Timeout: 15
      MemorySize: 256
      Environment:
        Variables:
          TABLE_NAME: !Ref AgriSenseSoilTelemetryTable
          S3_BUCKET: !Ref AgriSenseDataLakeBucket
      Code:
        ZipFile: |
          exports.handler = async (event) => {
            console.log("Received MQTT event from AWS IoT Core:", JSON.stringify(event));
            return { statusCode: 200, body: JSON.stringify({ message: "Processed" }) };
          };

  # 5. AWS IoT Core Topic Rule: Intercepts MQTT telemetry and routes to Lambda
  AgriSenseIoTRule:
    Type: AWS::IoT::TopicRule
    Properties:
      RuleName: !Sub 'AgriSenseTelemetryRule_\${Environment}'
      TopicRulePayload:
        RuleDisabled: false
        Sql: "SELECT * FROM 'agrisense/nepal/+/+/telemetry'"
        Description: 'Routes soil sensor MQTT packets to processing Lambda'
        Actions:
          - Lambda:
              FunctionArn: !GetAtt AgriSenseTelemetryProcessorFunction.Arn

Outputs:
  DynamoDBTableArn:
    Description: 'DynamoDB Hot Store Table ARN'
    Value: !GetAtt AgriSenseSoilTelemetryTable.Arn
  S3BucketName:
    Description: 'S3 Data Lake Bucket Name'
    Value: !Ref AgriSenseDataLakeBucket
  IoTEndpoint:
    Description: 'AWS IoT Core Data ATS Endpoint'
    Value: !Sub 'a3f9xxxx-ats.iot.\${AWS::Region}.amazonaws.com'`;

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Top Header Card */}
      <div className="bg-gradient-to-r from-stone-900 via-emerald-950 to-stone-900 text-white rounded-3xl p-6 sm:p-8 shadow-md border border-emerald-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-xs font-bold bg-emerald-500/30 text-emerald-300 border border-emerald-400/30 px-3 py-1 rounded-full uppercase tracking-wider flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5 text-emerald-300" />
                Cloud Engineering Specialization
              </span>
              <span className="text-xs font-semibold bg-white/10 text-stone-300 px-2.5 py-1 rounded-full border border-white/10">
                AWS Region: ap-south-1 (Mumbai)
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              AgriSense IoT &amp; AWS Cloud Integration Hub
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 mt-2 max-w-2xl leading-relaxed">
              Sensor uploads use the local AgriSense API and SQLite. The cloud diagrams and templates are examples only. No AWS service is connected.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Zap className="w-4 h-4 text-emerald-200" />
              <span>Launch Telemetry Simulator</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('iac')}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileCode className="w-4 h-4 text-emerald-300" />
              <span>AWS CloudFormation</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex flex-wrap gap-2 mt-6 pt-5 border-t border-white/10">
          {[
            { id: 'architecture' as const, label: 'Cloud Architecture & Pipeline', icon: Layers },
            { id: 'simulator' as const, label: 'Local Telemetry Simulator', icon: Radio },
            { id: 'edge-buffer' as const, label: 'Offline Edge Buffer (PPF Req)', icon: HardDrive },
            { id: 'iac' as const, label: 'AWS CloudFormation & Terraform (IaC)', icon: Cloud },
            { id: 'firmware' as const, label: 'ESP32 Firmware & Pinout', icon: Code2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isTabActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                  isTabActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white/5 hover:bg-white/15 text-stone-300 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isTabActive ? 'text-white' : 'text-emerald-300'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Cloud Architecture & Pipeline */}
      {activeTab === 'architecture' && (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-stone-100">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-700" />
                  <span>End-to-End AWS Serverless &amp; IoT Architecture</span>
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Designed for agricultural reliability, low bandwidth, and sub-second inference
                </p>
              </div>
              <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                FYP Cloud Engineering Spec
              </span>
            </div>

            {/* Interactive Architecture Diagram Flow */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Node 1: Edge */}
              <div
                onClick={() => setSelectedArchNode('edge')}
                className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                  selectedArchNode === 'edge'
                    ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'bg-stone-50 hover:bg-stone-100/70 border-stone-200'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                    <Cpu className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-200/80 text-emerald-900 px-2 py-0.5 rounded-full">
                    Tier 1: Edge
                  </span>
                </div>
                <h3 className="font-bold text-sm text-stone-900">ESP32 Sensor Probes</h3>
                <p className="text-xs text-stone-600 mt-1">
                  RS485 NPK, Capacitive Moisture, DS18B20 Temp, pH probe, with offline Flash buffer.
                </p>
                <div className="mt-3 text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                  <span>View edge specs</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>

              {/* Node 2: Ingestion */}
              <div
                onClick={() => setSelectedArchNode('iot-core')}
                className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                  selectedArchNode === 'iot-core'
                    ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'bg-stone-50 hover:bg-stone-100/70 border-stone-200'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center font-bold">
                    <Radio className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold bg-teal-200/80 text-teal-900 px-2 py-0.5 rounded-full">
                    Tier 2: Ingest
                  </span>
                </div>
                <h3 className="font-bold text-sm text-stone-900">AWS IoT Core</h3>
                <p className="text-xs text-stone-600 mt-1">
                  MQTT over TLS 8883, X.509 client certs, Topic Rules, Device Shadows for intermittent connectivity.
                </p>
                <div className="mt-3 text-[11px] font-semibold text-teal-800 flex items-center gap-1">
                  <span>View IoT broker</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>

              {/* Node 3: Processing & Hot Storage */}
              <div
                onClick={() => setSelectedArchNode('serverless')}
                className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                  selectedArchNode === 'serverless'
                    ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'bg-stone-50 hover:bg-stone-100/70 border-stone-200'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                    <Zap className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full">
                    Tier 3: Process
                  </span>
                </div>
                <h3 className="font-bold text-sm text-stone-900">Lambda &amp; DynamoDB</h3>
                <p className="text-xs text-stone-600 mt-1">
                  Serverless validation, time-series TTL hot store, CloudWatch anomaly alert generation.
                </p>
                <div className="mt-3 text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                  <span>View Lambda details</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>

              {/* Node 4: Storage Lake & AI Engine */}
              <div
                onClick={() => setSelectedArchNode('s3-ai')}
                className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                  selectedArchNode === 's3-ai'
                    ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'bg-stone-50 hover:bg-stone-100/70 border-stone-200'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center font-bold">
                    <Database className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold bg-sky-200/80 text-sky-900 px-2 py-0.5 rounded-full">
                    Tier 4: Storage &amp; AI
                  </span>
                </div>
                <h3 className="font-bold text-sm text-stone-900">S3 Lake &amp; Model API</h3>
                <p className="text-xs text-stone-600 mt-1">
                  Amazon S3 Parquet historical archive, satellite NDVI layers, Random Forest inference service.
                </p>
                <div className="mt-3 text-[11px] font-semibold text-sky-800 flex items-center gap-1">
                  <span>View storage &amp; ML</span>
                  <ArrowRight className="w-3 h-3" />
                </div>
              </div>
            </div>

            {/* Selected Node Details Box */}
            <div className="mt-6 p-5 rounded-2xl bg-stone-50 border border-stone-200">
              {selectedArchNode === 'edge' && (
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-emerald-700" />
                    <span>Tier 1: Edge Sensing Layer &amp; Local Hardware Details</span>
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Solar-powered ESP32 microcontroller with power management (deep sleep mode waking up every 15 minutes). Connected to Modbus RS485 optical NPK soil probe, capacitive analog moisture sensor (v2.0 corrosion resistant), and digital waterproof DS18B20 temperature sensor. Includes a circular Flash EEPROM buffer (up to 500 samples) so readings are never lost during mountain cellular blackouts.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-xs font-semibold">
                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-stone-700">Microcontroller: ESP32-WROOM-32D</div>
                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-stone-700">Protocol: MQTT over TLS (8883)</div>
                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-stone-700">Battery: 3.7V 3000mAh 18650 Li-ion</div>
                    <div className="bg-white p-2 rounded-lg border border-stone-200 text-stone-700">Solar: 5V 2W Monocrystalline</div>
                  </div>
                </div>
              )}

              {selectedArchNode === 'iot-core' && (
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <Radio className="w-4 h-4 text-teal-700" />
                    <span>Tier 2: AWS IoT Core Configuration &amp; Topic Taxonomy</span>
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Mutual TLS authentication using per-device X.509 certificates and private keys. Topic structure adheres to best practices: <code className="bg-stone-200 px-1 py-0.5 rounded text-[11px]">agrisense/nepal/&#123;district&#125;/&#123;deviceId&#125;/telemetry</code>. AWS IoT Rules Engine intercepts payloads with SQL expression <code className="bg-stone-200 px-1 py-0.5 rounded text-[11px]">SELECT * FROM 'agrisense/nepal/+/+/telemetry'</code> and asynchronously invokes AWS Lambda.
                  </p>
                </div>
              )}

              {selectedArchNode === 'serverless' && (
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-700" />
                    <span>Tier 3: Serverless Transformation (Lambda) &amp; Hot Store (DynamoDB)</span>
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    The Node.js 20.x Lambda function normalizes raw ADC values, performs outlier filtering, injects timestamp metadata, and executes a batch write to DynamoDB table <code className="bg-stone-200 px-1 py-0.5 rounded text-[11px]">AgriSense_SoilTelemetry</code> (Partition Key: <code className="bg-stone-200 px-1 py-0.5 rounded text-[11px]">deviceId</code>, Sort Key: <code className="bg-stone-200 px-1 py-0.5 rounded text-[11px]">timestamp</code>). DynamoDB TTL automatically ages out raw minute data after 90 days to minimize cloud hosting cost.
                  </p>
                </div>
              )}

              {selectedArchNode === 's3-ai' && (
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-stone-900 flex items-center gap-2">
                    <Database className="w-4 h-4 text-sky-700" />
                    <span>Tier 4: Amazon S3 Data Lake &amp; SageMaker ML Inference</span>
                  </h4>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Hourly telemetry rollups are archived into Amazon S3 in Apache Parquet columnar format, partitioned by year/month/district. This data lake feeds satellite NDVI raster correlations and continuous retraining of the Random Forest crop recommender and ARIMA-LSTM price forecasting engine.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Local Telemetry Simulator */}
      {activeTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Sliders and Node selection */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200 p-6 sm:p-7 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-stone-100">
              <div>
                <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
                  <Radio className="w-5 h-5 text-emerald-700" />
                  <span>Field Probe Telemetry Controller</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Register a browser simulator in the admin dashboard first.
                </p>
              </div>
              <span className="text-xs font-semibold bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                {selectedNodeId || 'No device selected'}
              </span>
            </div>

            {/* Select District / Node */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">Target District</label>
                <select
                  value={selectedDistrict}
                  onChange={(e) => onSelectDistrict(e.target.value)}
                  className="w-full text-xs font-medium p-2.5 rounded-xl border border-stone-200 bg-stone-50 focus:outline-none focus:border-emerald-600"
                >
                  {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, item]) => (
                    <option key={key} value={key}>
                      {item.name.split(' (')[0]} ({item.region})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 block mb-1">Hardware Device ID</label>
                <input className="w-full rounded-lg border p-2 text-sm" value={selectedNodeId} disabled={isPublishing}
                  onChange={e => { setSelectedNodeId(e.target.value); setKey(''); setPublishSuccess(false); }} placeholder="Simulator device ID" />
                <input type="password" autoComplete="off" aria-label="Device key" placeholder="Device key"
                  className="mt-2 w-full rounded-lg border p-2 text-sm" value={key} onChange={e => setKey(e.target.value)} />
              </div>
            </div>

            {/* Sensor Sliders Grid */}
            <div className="space-y-4 pt-2">
              <label className="block text-sm">Air humidity · {simHumidity}%
                <input className="w-full accent-blue-600" type="range" min="0" max="100" value={simHumidity}
                  onChange={e => setSimHumidity(Number(e.target.value))} />
              </label>
              {/* Nitrogen */}
              <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                <div className="flex justify-between items-center text-xs font-bold mb-1">
                  <span className="text-stone-700 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                    <span>Soil Nitrogen (N)</span>
                  </span>
                  <span className="text-sm font-extrabold text-emerald-800">{simN} kg/ha</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="180"
                  value={simN}
                  onChange={(e) => setSimN(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              {/* Phosphorus & Potassium */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700">Phosphorus (P)</span>
                    <span className="text-sm font-extrabold text-emerald-800">{simP} kg/ha</span>
                  </div>
                  <input
                    type="range"
                    min="5"
                    max="140"
                    value={simP}
                    onChange={(e) => setSimP(Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>

                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700">Potassium (K)</span>
                    <span className="text-sm font-extrabold text-emerald-800">{simK} kg/ha</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="180"
                    value={simK}
                    onChange={(e) => setSimK(Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>
              </div>

              {/* Moisture & Soil pH */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700 flex items-center gap-1">
                      <Droplets className="w-3.5 h-3.5 text-blue-600" />
                      <span>Soil Moisture</span>
                    </span>
                    <span className="text-sm font-extrabold text-blue-700">{simMoisture}%</span>
                  </div>
                  <input
                    type="range"
                    min="15"
                    max="95"
                    value={simMoisture}
                    onChange={(e) => setSimMoisture(Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>

                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700">Soil pH</span>
                    <span className="text-sm font-extrabold text-stone-900">{simPh} pH</span>
                  </div>
                  <input
                    type="range"
                    min="4.5"
                    max="8.5"
                    step="0.1"
                    value={simPh}
                    onChange={(e) => setSimPh(Number(e.target.value))}
                    className="w-full accent-stone-700 cursor-pointer"
                  />
                </div>
              </div>

              {/* Temperature & Battery */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700 flex items-center gap-1">
                      <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                      <span>Soil Temperature</span>
                    </span>
                    <span className="text-sm font-extrabold text-amber-700">{simTemp}°C</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="42"
                    step="0.5"
                    value={simTemp}
                    onChange={(e) => setSimTemp(Number(e.target.value))}
                    className="w-full accent-amber-600 cursor-pointer"
                  />
                </div>

                <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200">
                  <div className="flex justify-between items-center text-xs font-bold mb-1">
                    <span className="text-stone-700">Node Battery</span>
                    <span className="text-sm font-extrabold text-emerald-800">{simBattery}%</span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={simBattery}
                    onChange={(e) => setSimBattery(Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isPublishing}
                onClick={handlePublishTelemetry}
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
              >
                <Zap className={`w-4 h-4 ${isPublishing ? 'animate-spin' : ''}`} />
                <span>{isPublishing ? 'Saving…' : 'Save simulated reading'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const reading: SoilTelemetryReading = {
                    timestamp: new Date().toISOString(),
                    source: 'simulator', quality: 'simulated', humidity: simHumidity,
                    nitrogen: simN,
                    phosphorus: simP,
                    potassium: simK,
                    ph: simPh,
                    soilMoisture: simMoisture,
                    soilTemperature: simTemp,
                    electricalConductivityUsCm: 480,
                    batteryPct: simBattery,
                  };
                  onApplyTelemetryToCropPlan(reading, selectedDistrict);
                }}
                className="py-3 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                title="Send these soil values directly into the Random Forest crop recommender"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Apply to Crop Recommender &rarr;</span>
              </button>
            </div>

            {publishError && <p role="alert" className="text-sm text-red-700">{publishError}</p>}
            {publishSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold flex items-center justify-between animate-in fade-in">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Last reading saved in SQLite.</span>
                </span>
                <span className="text-[11px] text-emerald-700">{lastPublishedTime}</span>
              </div>
            )}
          </div>

          {/* Right Column: Live AWS Cloud Terminal & JSON Payload */}
          <div className="lg:col-span-5 space-y-5">
            {/* Live Terminal */}
            <div className="bg-slate-950 text-slate-100 rounded-3xl p-5 shadow-lg border border-slate-800 flex flex-col h-[340px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-mono font-bold text-slate-300">Local upload log</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span className="text-[10px] font-mono text-emerald-400 uppercase">HTTP</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto font-mono text-[11px] space-y-2.5 pt-3 leading-relaxed">
                {terminalLogs.map((log) => (
                  <div key={log.id} className="flex items-start gap-2">
                    <span className="text-slate-500 shrink-0">[{log.time}]</span>
                    <span
                      className={`font-bold shrink-0 ${
                        log.level === 'SUCCESS' ? 'text-emerald-400' : log.level === 'WARN' ? 'text-amber-400' : 'text-sky-400'
                      }`}
                    >
                      {log.level}:
                    </span>
                    <span className="text-slate-200">{log.message}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Generated MQTT Payload Preview */}
            <div className="bg-white rounded-3xl border border-stone-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-emerald-700" />
                  <span>Sensor values</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyCode(
                      JSON.stringify(sample, null, 2),
                      'payload'
                    )
                  }
                  className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 flex items-center gap-1 cursor-pointer"
                >
                  {copySuccess === 'payload' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copySuccess === 'payload' ? 'Copied' : 'Copy JSON'}</span>
                </button>
              </div>

              <pre className="bg-stone-900 text-stone-100 p-3.5 rounded-xl text-[11px] font-mono overflow-x-auto">
                {JSON.stringify(sample, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Offline Edge Buffer (PPF Requirement) */}
      {activeTab === 'edge-buffer' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
            <div>
              <div className="flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base sm:text-lg font-bold text-stone-900">
                  PPF Objective 3: Offline Edge Processing &amp; Flash Buffering
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                Fulfilling: &ldquo;supports edge processing even in non-Internet connectivity&rdquo;
              </p>
            </div>
            <span className="text-[11px] font-bold text-emerald-900 bg-emerald-100 px-3 py-1 rounded-full border border-emerald-300">
              Edge-to-Cloud Fault Tolerance
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h4 className="font-bold text-sm text-stone-800">Edge Fault-Tolerance Mechanics</h4>
              <p className="text-xs text-stone-600 leading-relaxed">
                This demonstration shows a possible flash queue. The current Wokwi sketch buffers up to 12 timestamped readings in RAM when HTTPS is configured. A restart clears that queue.
              </p>
              <ul className="text-xs text-stone-600 space-y-2 list-disc pl-4">
                <li>Local thresholding: Performs edge evaluation (alerts buzzer if soil moisture drops below critical 25%).</li>
                <li>Stores up to 500 readings locally in compact binary serialization.</li>
                <li>Auto-reconnect handler: Once GSM/WiFi signal is detected, the node streams a batch replay packet to AWS IoT Core with original timestamps preserved.</li>
              </ul>

              {/* Interactive Offline Simulation Toggle */}
              <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 flex items-center justify-between">
                <div>
                  <div className="font-bold text-xs text-stone-900">Simulate Rural Network Blackout</div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    {isNetworkOffline ? 'Network disconnected: Node buffering locally' : 'Network online: Direct MQTT publishing'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNetworkOffline(!isNetworkOffline)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    isNetworkOffline
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-emerald-700 text-white shadow-xs'
                  }`}
                >
                  {isNetworkOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
                  <span>{isNetworkOffline ? 'Offline (Buffering)' : 'Online (Connected)'}</span>
                </button>
              </div>
            </div>

            {/* Edge Buffer Queue State */}
            <div className="bg-stone-900 text-stone-100 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-stone-800 font-mono">
                <span className="text-emerald-400 font-bold">Local ESP32 SPIFFS Buffer Queue</span>
                <span className="text-stone-400">{offlineBufferQueue.length} records pending</span>
              </div>

              <div className="space-y-2">
                {offlineBufferQueue.map((item, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-stone-800/80 text-[11px] font-mono flex items-center justify-between">
                    <span className="text-stone-300">#{idx + 1} {item.timestamp}</span>
                    <span className="text-emerald-400">Moisture: {item.moisture}%</span>
                    <span className="text-amber-300">{item.temp}°C</span>
                    <span className="text-[10px] bg-stone-700 px-1.5 py-0.5 rounded text-stone-300">Queued</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setOfflineBufferQueue([]);
                  setTerminalLogs((prev) => [
                    {
                      id: Math.random().toString(),
                      time: new Date().toLocaleTimeString(),
                      level: 'SUCCESS',
                      message: `Replay demonstration only. No samples were sent.`,
                    },
                    ...prev,
                  ]);
                }}
                disabled={offlineBufferQueue.length === 0}
                className="w-full mt-3 py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Simulate Connection Replay (Burst Sync)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AWS Infrastructure as Code (IaC) */}
      {activeTab === 'iac' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
            <div>
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base sm:text-lg font-bold text-stone-900">
                  AWS CloudFormation &amp; Infrastructure as Code (IaC)
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                Automated provisioning template for AWS IoT Core, Lambda, DynamoDB, S3, and CloudWatch
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyCode(cloudFormationYaml, 'cfn')}
                className="px-3.5 py-1.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {copySuccess === 'cfn' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copySuccess === 'cfn' ? 'Copied' : 'Copy Template'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadIaC(cloudFormationYaml, 'agrisense-aws-cloudformation.yaml')}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download YAML</span>
              </button>
            </div>
          </div>

          <pre className="bg-stone-950 text-stone-100 p-5 rounded-2xl text-xs font-mono overflow-x-auto max-h-[500px]">
            {cloudFormationYaml}
          </pre>
        </div>
      )}

      {/* TAB 5: ESP32 Firmware & Pinout */}
      {activeTab === 'firmware' && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
            <div>
              <div className="flex items-center gap-2">
                <Code2 className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base sm:text-lg font-bold text-stone-900">
                  ESP32 Microcontroller C++ / Arduino Firmware
                </h3>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                Wokwi DHT22 on GPIO 27, moisture on 34, N/P/K on 35/32/33 and OLED on 21/22. See wokwi/ for wiring and libraries.
              </p>
            </div>

            <button
              type="button"
              onClick={() => handleCopyCode(arduinoFirmwareCode, 'firmware')}
              className="px-3.5 py-1.5 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copySuccess === 'firmware' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copySuccess === 'firmware' ? 'Copied' : 'Copy Firmware'}</span>
            </button>
          </div>

          <pre className="bg-stone-950 text-stone-100 p-5 rounded-2xl text-xs font-mono overflow-x-auto max-h-[500px]">
            {arduinoFirmwareCode}
          </pre>
        </div>
      )}
    </div>
  );
};
