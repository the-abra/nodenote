# Base image
FROM node:20-alpine

# Set NODE_PATH to /node_modules so node/vite can resolve dependencies globally
ENV NODE_PATH=/node_modules
ENV PATH=/node_modules/.bin:$PATH

# Install dependencies into root /node_modules outside /app
WORKDIR /
COPY UI/package.json ./package.json
RUN npm install

# Set working directory for application code
WORKDIR /app

CMD [ "npm", "run", "dev" ]
