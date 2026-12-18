#!/usr/bin/env bash
# Roda todas as suites (simulador do Apps Script + cliente em jsdom). Falha se alguma suite falhar.
cd "$(dirname "$0")"
rc=0
for f in duplicados.test.js server.test.js server2.test.js server3.test.js server4.test.js server5.test.js server6.test.js server7.test.js server8.test.js server9.test.js server10.test.js server11.test.js server12.test.js server13.test.js server14.test.js server15.test.js server18.test.js server19.test.js server20.test.js server21.test.js server22.test.js server23.test.js server24.test.js server25.test.js server26.test.js server27.test.js perf10.test.js perf11.test.js client.test.js client2.test.js client3.test.js client4.test.js client5.test.js client6.test.js client7.test.js client8.test.js client9.test.js client10.test.js client11.test.js client12.test.js client13.test.js client15.test.js client16.test.js client17.test.js client18.test.js client19.test.js client20.test.js client21.test.js client22.test.js client23.test.js server16.test.js server17.test.js client14.test.js; do
  out=$(node "$f" 2>&1); code=$?
  echo "$out" | grep -E "passaram|FALHA|->" || true
  [ $code -ne 0 ] && { echo "FALHOU: $f"; rc=1; }
done
# testes da v10.1 em diante (simulador próprio em tests/lotes)
out=$(node lotes/run-all.js 2>&1); code=$?
echo "$out" | grep -E "passaram|FALHA" || true
[ $code -ne 0 ] && { echo "FALHOU: lotes"; rc=1; }
exit $rc
