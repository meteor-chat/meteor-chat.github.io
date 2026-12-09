# task-cli

CLI kecil untuk mencatat tugas harian. Data disimpan di `.tasks.json` pada folder kerja.

```
tasks add Beli susu --priority high
tasks list
tasks list --all
tasks done 1
```

## Struktur

- `bin/cli.js`: entry point, membaca dan menyimpan `.tasks.json`
- `src/cli.js`: memilih perintah dan menangani error
- `src/args.js`: parser argumen sederhana
- `src/store.js`: penyimpanan tugas di memori
- `src/format.js`: format satu baris tugas
- `src/commands/`: satu file per perintah
- `test/`: tes dengan `node:test`
