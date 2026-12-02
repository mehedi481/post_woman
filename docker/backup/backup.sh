#!/bin/sh
# Nightly logical backup of the POST_WOMAN database with retention.
# Secrets inside the dump stay encrypted (ENCRYPTION_KEY is not in the database);
# keep the key backed up separately or the dump cannot be fully restored.
set -eu
: "${MYSQL_HOST:=mysql}" "${MYSQL_DATABASE:?}" "${MYSQL_USER:?}" "${MYSQL_PASSWORD:?}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"

while true; do
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  file="$BACKUP_DIR/post_woman-$stamp.sql.gz"
  echo "[backup] writing $file"
  if MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -h "$MYSQL_HOST" -u "$MYSQL_USER" --single-transaction --routines --no-tablespaces "$MYSQL_DATABASE" | gzip > "$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "[backup] done ($(du -h "$file" | cut -f1))"
  else
    rm -f "$file.tmp"
    echo "[backup] FAILED" >&2
  fi
  find "$BACKUP_DIR" -name 'post_woman-*.sql.gz' -mtime +"$RETENTION_DAYS" -delete
  sleep "$INTERVAL_SECONDS"
done
