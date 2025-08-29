import React, { useEffect, useState } from 'react';
import { BASE, setBase, put, get, del, range } from './api';

export default function App() {
  const [base, setBaseUrl] = useState(BASE);
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  const [out, setOut] = useState<string>('');
  const [start, setStart] = useState('a');
  const [end, setEnd] = useState('z');

  useEffect(()=>{ setBase(base); }, [base]);

  return (
    <div style={{ fontFamily: 'system-ui, Arial', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>MoniepointKV Console</h2>
        <div>
          Backend base:
          <input value={base} onChange={e=> setBaseUrl(e.target.value)} style={{ marginLeft: 8, width: 320 }} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
          <h3>Write</h3>
          <input placeholder="key" value={k} onChange={e=> setK(e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
          <textarea placeholder="value" value={v} onChange={e=> setV(e.target.value)} style={{ width: '100%', height: 120 }} />
          <button onClick={async ()=> { const r = await put(k, v); setOut(JSON.stringify(r)); }}>Put</button>
        </div>
        <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
          <h3>Read</h3>
          <input placeholder="key" value={k} onChange={e=> setK(e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={async ()=> { const r = await get(k); setOut(r === null ? 'not found' : r); }}>Get</button>
            <button onClick={async ()=> { const r = await del(k); setOut(JSON.stringify(r)); }}>Delete</button>
          </div>
        </div>
        <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
          <h3>Range</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input placeholder="start" value={start} onChange={e=> setStart(e.target.value)} />
            <input placeholder="end" value={end} onChange={e=> setEnd(e.target.value)} />
            <button onClick={async ()=> { const r = await range(start, end); setOut(JSON.stringify(r)); }}>Fetch</button>
          </div>
        </div>
        <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
          <h3>Output</h3>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{out}</pre>
        </div>
      </div>
    </div>
  );
}
