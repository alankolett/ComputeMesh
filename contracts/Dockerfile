FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY hardhat.config.js ./
COPY contracts ./contracts
COPY scripts ./scripts
COPY test ./test

RUN chmod +x scripts/start.sh && npx hardhat compile

ENV PORT=80
EXPOSE 80

CMD ["sh", "scripts/start.sh"]
