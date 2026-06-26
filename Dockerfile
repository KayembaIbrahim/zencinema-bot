FROM node:20-alpine
WORKDIR /app
RUN apk add --no-cache git
COPY package*.json ./
RUN npm install --production
COPY . .
RUN chmod +x start.sh
ENV BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
ENV CHANNEL_ID="@Zainsdepinfactory"
ENV OWNER_ID="955396728"
ENV ADMIN_IDS="955396728,998248732"
EXPOSE 3001
CMD ["/bin/sh", "start.sh"]
