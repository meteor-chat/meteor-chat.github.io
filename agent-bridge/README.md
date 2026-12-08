# Meteor Agent Bridge

Jembatan lokal ringan dan aman untuk **Meteor Agent** (`/agent`).

## Menjalankan

```bash
npx meteor-agent-bridge@1
```

Untuk pengembangan dari `localhost`, tambahkan `--allow-localhost`:

```bash
node agent-bridge/bin/meteor-agent-bridge.js --allow-localhost
```

## Keamanan

- Mendengarkan hanya di `127.0.0.1` (bawaan port `47891`).
- Validasi ketat header `Host`, `Origin`, dan **token sesi acak per-sesi**.
- Root-jail berbasiskan `fs.realpath`: seluruh pembacaan, pencarian, penulisan, patch, dan eksekusi perintah dikunci di dalam folder `--cwd`.
