const allowedOrigins = [
    "https://olivetbhsnosa.org",
    "https://www.olivetbhsnosa.org",
];

if (process.env.NODE_ENV !== "production") {
    allowedOrigins.push("http://localhost:5173");
}

export const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }

        return callback(new Error(`CORS blocked origin: ${origin}`));
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
};
