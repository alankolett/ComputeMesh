FROM node:22-alpine

WORKDIR /app

COPY package.json ./
RUN npm install

COPY hardhat.config.js ./
COPY contracts ./contracts
COPY scripts ./scripts
COPY test ./test

RUN chmod +x scripts/start.sh && npx hardhat compile

EXPOSE 8545

CMD ["sh", "scripts/start.sh"]
