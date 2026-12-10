#!/bin/sh
# Yedek doğrulama: SQLite DB'yi `sqlite3 .backup` ile geçici kopyaya alır, `PRAGMA integrity_check`
# ve `PRAGMA foreign_key_check` çalıştırır, kritik tabloların satır sayısını yazar.
# Hata varsa sıfırdan farklı çıkar. Kullanım: scripts/backup-verify.sh [db]  (yoksa $OPENMERS_DB)
set -eu

DB=${1:-${OPENMERS_DB:-}}
if [ -z "$DB" ]; then
  echo "backup-verify: DB yolu yok (argüman ya da OPENMERS_DB)" >&2
  exit 2
fi
if [ ! -f "$DB" ]; then
  echo "backup-verify: DB bulunamadı: $DB" >&2
  exit 2
fi
if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "backup-verify: sqlite3 bulunamadı" >&2
  exit 2
fi

# Katalog, sipariş ve kimlik tabloları: yedekte eksikse gerçek bir sorun var.
TABLES="channels admin_users products product_variants prices price_lists stock_levels stock_locations orders order_lines payments customers"

tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/openmers-backup-verify.XXXXXX")
trap 'rm -rf "$tmpdir"' EXIT INT TERM
backup="$tmpdir/backup.sqlite"

fail=0

if ! sqlite3 "$DB" ".backup '$backup'"; then
  echo "backup-verify: .backup başarısız: $DB" >&2
  exit 1
fi
if [ ! -s "$backup" ]; then
  echo "backup-verify: yedek dosyası boş" >&2
  exit 1
fi

integrity=$(sqlite3 "$backup" "PRAGMA integrity_check;" | tr -d '\r')
if [ "$integrity" != "ok" ]; then
  echo "backup-verify: integrity_check başarısız:" >&2
  printf '%s\n' "$integrity" >&2
  fail=1
else
  echo "integrity_check: ok"
fi

fk=$(sqlite3 "$backup" "PRAGMA foreign_key_check;" | tr -d '\r')
if [ -n "$fk" ]; then
  echo "backup-verify: foreign_key_check ihlalleri:" >&2
  printf '%s\n' "$fk" >&2
  fail=1
else
  echo "foreign_key_check: ok"
fi

for table in $TABLES; do
  exists=$(sqlite3 "$backup" "SELECT 1 FROM sqlite_master WHERE type='table' AND name='$table';" | tr -d '\r')
  if [ "$exists" != "1" ]; then
    echo "backup-verify: kritik tablo yok: $table" >&2
    fail=1
    continue
  fi
  rows=$(sqlite3 "$backup" "SELECT count(*) FROM \"$table\";" | tr -d '\r')
  echo "rows $table: $rows"
done

if [ "$fail" -ne 0 ]; then
  echo "backup-verify: BAŞARISIZ" >&2
  exit 1
fi
echo "backup-verify: ok"
