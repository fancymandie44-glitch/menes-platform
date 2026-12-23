FROM postgres:16-alpine AS pgclient

FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache tar zstd-libs lz4-libs libldap libcrypto3 libssl3 krb5-libs libedit
COPY --from=pgclient /usr/local/bin/pg_dump /usr/local/bin/pg_restore /usr/local/bin/psql /usr/local/bin/
COPY --from=pgclient /usr/local/lib/libpq.so.5 /usr/local/lib/libpq.so.5
ENV LD_LIBRARY_PATH=/usr/local/lib
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src
ENV NODE_ENV=production
CMD ["node", "src/server.js"]
