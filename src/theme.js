const theme = {
  colors: {
    bgDeep: "#FFFFFF",

    overlayDark: "rgba(255,255,255,0.15)",
    overlayMid: "rgba(255,255,255,0.08)",
    overlayEdge: "rgba(255,255,255,0.25)",

    white: "#000000",
    whiteHigh: "#111111",
    whiteMid: "#444444",
    whiteLow: "#666666",
    whiteFaint: "#DDDDDD",

    borderGlass: "#0095B6",
    btnHoverBg: "#0095B6",
    btnDefaultBg: "#FFFFFF",

    gold: "#0095B6",
  },

  fonts: {
  display: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
  body: "'Poppins', sans-serif",
  subtitle: "'Pacifico', cursive",
},

  breakpoints: {
    mobile: "@media (max-width: 600px)",
    tablet: "@media (max-width: 960px)",
  },

  timing: {
    fadeInUp: "0.9s ease both",
    fadeInDown: "0.85s ease both",
    shimmer: "4.5s linear infinite",
    pulse: "2.6s ease-in-out infinite",
    hover:
      "transform 0.28s cubic-bezier(0.34,1.56,0.64,1), background 0.22s ease, box-shadow 0.22s ease",
  },
};

export default theme;