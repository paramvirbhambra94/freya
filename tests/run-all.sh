#!/bin/bash
cd /workspace/neuro-jerome
export NODE_PATH=/workspace/mu-e2e/node_modules SUPABASE_SECRET_KEY=sb_secret_local
echo "== unit"; node --test tests/*.test.js 2>&1 | grep -E "^ℹ (pass|fail)|not ok" 
echo "== isolation"; FREYA_IT=1 SUPABASE_URL=http://127.0.0.1:3011 GEMINI_API_KEY=test node tests/isolation.int.js 2>&1 | tail -2
echo "== futures mock"; node tests/futures.mock-e2e.mjs 2>&1 | tail -2
echo "== openai realtime mock"; SUPABASE_URL=http://127.0.0.1:3011 node tests/openai.mock-e2e.js 2>&1 | tail -1
echo "== openai token int"; SUPABASE_URL=http://127.0.0.1:3011 node tests/openai-token.int.js 2>&1 | tail -1
echo "== proactive int"; SUPABASE_URL=http://127.0.0.1:3011 node tests/proactive.int.js 2>&1 | tail -1
echo "== futures layout"; OUT=/workspace/neuro-work/shots node tests/futures.layout.mjs 2>&1 | tail -1
echo "== layout"; SUPABASE_URL=http://127.0.0.1:3011 BASE=http://127.0.0.1:8097/ node tests/layout.browser.js 2>&1 | tail -6
echo "== e2e chromium"; LOCAL=http://127.0.0.1:8097 SUPABASE_URL=http://127.0.0.1:3011 node tests/e2e.browser.js chromium 2>&1 | tail -6
echo DONE
