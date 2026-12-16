const decodeValue = (raw) => {
   const i = raw.indexOf(':');
   if (i > -1) {
      const type = raw.slice(0, i), val = raw.slice(i + 1);
      switch (type) {
         case 'int': return parseInt(val, 10);
         case 'float': return parseFloat(val);
         case 'bool': return val.toLowerCase() === 'true';
         case 'NoneType': return null;
      }
   }
   return raw;
};

const decode = (s) => decodeURIComponent(s.replace(/\+/g, ' '));

export function parseBcp(line) {
   const q = line.indexOf('?');
   if (q === -1) return { command: line.trim().toLowerCase(), params: {} };
   const command = line.slice(0, q).toLowerCase();
   const query = line.slice(q + 1);
   if (query.startsWith('json=')) {
      try { return { command, params: JSON.parse(query.slice(5)) }; } catch {}
   }
   const params = {};
   for (const pair of query.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      params[decode(eq === -1 ? pair : pair.slice(0, eq))] = decodeValue(eq === -1 ? '' : decode(pair.slice(eq + 1)));
   }
   if (typeof params.json === 'string') {
      try { Object.assign(params, JSON.parse(params.json)); delete params.json; } catch {}
   }
   return { command, params };
}

const encodeValue = (v) => {
   if (v === null || v === undefined) return 'NoneType:';
   if (typeof v === 'boolean') return `bool:${v ? 'True' : 'False'}`;
   if (typeof v === 'number') return Number.isInteger(v) ? `int:${v}` : `float:${v}`;
   return String(v);
};

export function encodeBcp(command, params = {}) {
   const entries = Object.entries(params).filter(([, v]) => v !== undefined);
   if (entries.some(([, v]) => typeof v === 'object' && v !== null)) return `${command}?json=${JSON.stringify(params)}`;
   const parts = entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(encodeValue(v))}`);
   return parts.length ? `${command}?${parts.join('&')}` : command;
}
