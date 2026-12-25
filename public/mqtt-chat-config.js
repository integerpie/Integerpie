/* MQTT fast lane for the chat. Leave url empty = OFF: the chat works exactly as before, through the database.
   Now it uses the same free public broker as the clock (it needs no account). That is safe because the topic is only a hash of "room"
   and every message is encrypted with a key made from "room": keep the room word secret. */
window.MQTT_CHAT = {
  url: "wss://broker.hivemq.com:8884/mqtt",
  user: "",
  pass: "",
  room: "bb4aa0d2be1229313c2b"
};
/* The private broker (Sajjad's EMQX Cloud, Gameroom). Settings > Chat mode > MQTT broker: Public / Private picks which one the MQTT mode uses
   (the other phone follows). Same room word, so the topic and the encryption key are the same on both brokers. */
window.MQTT_CHAT_PRIVATE = {
  url: "wss://r11d6711.aka.eu-central-1.emqxsl.com:8084/mqtt",
  user: "integerpie",
  pass: "8539 is the real value of pie",
  room: window.MQTT_CHAT.room
};
