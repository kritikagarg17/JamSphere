import React, { useEffect, useState } from "react";

function HistoryPage({ onBack, onReadMore }) {
  const [history, setHistory] = useState([]);

  useEffect(() => {
    fetch("http://127.0.0.1:5000/history")
      .then((res) => res.json())
      .then((data) => setHistory(data))
      .catch((err) => console.error(err));
  }, []);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#ffffff",
        color: "#000",
        padding: "40px",
        fontFamily: "Poppins, sans-serif",
      }}
    >
      <button
        onClick={onBack}
        style={{
          background: "#0095B6",
          color: "#fff",
          border: "none",
          padding: "12px 24px",
          borderRadius: "10px",
          cursor: "pointer",
          marginBottom: "30px",
          fontWeight: "bold",
          fontSize: "15px",
        }}
      >
        ← Back to Home
      </button>

      <h1
        style={{
          color: "#0095B6",
          marginBottom: "40px",
          fontSize: "3rem",
          textAlign: "center",
          fontFamily:
            "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
          letterSpacing: "1px",
        }}
      >
        HISTORY OF JAMSHEDPUR
      </h1>

      <div
        style={{
          display: "grid",
          gap: "25px",
        }}
      >
        {history.map((section) => (
          <div
            key={section.id}
            style={{
              background: "#ffffff",
              padding: "30px",
              borderRadius: "18px",
              border: "1px solid rgba(0,149,182,0.15)",
              boxShadow: "0 8px 25px rgba(0,0,0,0.06)",
            }}
          >
            <h2
              style={{
                color: "#0095B6",
                marginBottom: "15px",
                fontFamily:
                  "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
                fontSize: "2rem",
              }}
            >
              {section.section_title}
            </h2>

            <p
              style={{
                color: "#444",
                lineHeight: "1.9",
                marginBottom: "20px",
                fontSize: "16px",
              }}
            >
              {section.content.substring(0, 250)}...
            </p>

            <button
              onClick={() => onReadMore(section)}
              style={{
                background: "#0095B6",
                color: "#fff",
                border: "none",
                padding: "12px 22px",
                borderRadius: "10px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "14px",
              }}
            >
              Read More →
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default HistoryPage;