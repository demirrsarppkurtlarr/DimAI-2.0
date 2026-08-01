#!/usr/bin/env node
const api = process.env.API_URL ?? 'http://127.0.0.1:4000';
const res = await fetch(`${api}/health`);
const body = await res.json();
console.log(JSON.stringify(body, null, 2));
process.exit(res.ok ? 0 : 1);
