#!/usr/bin/env bash
# Mỗi giây đếm kết nối Postgres của role agent; Ctrl+C để dừng và in số lớn nhất.
CONTAINER=${POSTGRES_CONTAINER:-profitbrain-postgres-1}
DB=$(grep '^POSTGRES_DB=' "$(dirname "$0")/../backend/.env" | cut -d= -f2)
USER=$(grep '^POSTGRES_USER=' "$(dirname "$0")/../backend/.env" | cut -d= -f2)
MAX=0
trap 'echo; echo "max agent connections: $MAX"; exit 0' INT TERM
while true; do
  N=$(docker exec "$CONTAINER" psql -U "$USER" -d "$DB" -At -c \
    "select count(*) from pg_stat_activity where usename = 'profitbrain_agent'" 2>/dev/null || echo 0)
  [ "$N" -gt "$MAX" ] 2>/dev/null && MAX=$N
  echo "$(date +%T) agent connections: $N (max $MAX)"
  sleep 1
done
