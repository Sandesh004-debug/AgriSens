import React, { useEffect, useState } from 'react';

type Quote = {
  seriesId: string; product: string; productId: string; market: string;
  district: string; month: string; price: number; unit: string;
};

export function RetailPrices({ isNp }: { isNp: boolean }) {
  const [open, setOpen] = useState(false);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [product, setProduct] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setFailed(false);
    fetch('/api/market/retail', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.quotes) || !data.quotes.length) throw new Error();
        if (controller.signal.aborted) return;
        setQuotes(data.quotes);
        setProduct(old => data.quotes.some((r: Quote) => r.productId === old) ? old : data.quotes[0].productId);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open]);
  const options = new Map(quotes.map(r => [r.productId, r.product]));
  return (
    <details onToggle={e => setOpen(e.currentTarget.open)} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
      <summary className="cursor-pointer font-bold text-emerald-900">
        {isNp ? 'बजारअनुसार मासिक खुद्रा मूल्य (WFP)' : 'Monthly retail prices by market (WFP)'}
      </summary>
      <p className="my-3 text-xs text-slate-600">
        {isNp ? 'हरेक बजारको पछिल्लो उपलब्ध महिना हेर्नुहोस्। यी मूल्यहरू थोक मूल्यको पूर्वानुमानमा प्रयोग हुँदैनन्।'
          : 'Each market shows its latest available month. Check the dates and units before comparing. Wholesale forecasts exclude these retail prices.'}
      </p>
      {failed ? <p role="alert">{isNp ? 'खुद्रा मूल्य उपलब्ध छैन।' : 'Retail data unavailable. Reopen to retry.'}</p>
        : !quotes.length ? <p role="status">{isNp ? 'लोड हुँदैछ…' : 'Loading prices…'}</p> :
        <>
          <label className="text-xs font-bold">{isNp ? 'वस्तु' : 'Retail product'}
            <select value={product} onChange={e => setProduct(e.target.value)} className="ml-3 rounded-lg border border-slate-300 bg-white p-2">
              {[...options].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="mt-3 max-h-72 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-100">
                <tr>{(isNp ? ['बजार','महिना','मूल्य (रु.)','एकाइ'] : ['Market','Month','Price (NPR)','Unit']).map(h => <th key={h} className="p-2">{h}</th>)}</tr>
              </thead>
              <tbody>{quotes.filter(q => q.productId === product).map(q =>
                <tr key={q.seriesId} className="border-b border-slate-100">
                  <td className="p-2">{q.market} · {q.district}</td><td className="p-2">{q.month}</td>
                  <td className="p-2 font-semibold">{q.price.toFixed(2)}</td><td className="p-2">{q.unit}</td>
                </tr>)}</tbody>
            </table>
          </div>
        </>}
    </details>
  );
}
