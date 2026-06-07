import React from "react";

function HistoryDetailPage({ section, onBack }) {
  const images = {
    "Origins of Jamshedpur": [
      "/images/history/jamshedji.jpg",
      "/images/history/sakchi.jpg"
    ],

    "Birth of Tata Steel and Industrial Innovation": [
      "/images/tata steel/oldtatasteel.jpg",
      "/images/tata steel/newtatastell.jpg",
      "/images/tata steel/tatasteel2.jpg"
    ],

    "India's First Planned City and Land of Forests": [
      "/images/forest/forest1.jpg",
      "/images/forest/forest2.jpg",
      "/images/forest/forest3.jpg",
      "/images/forest/forest4.jpg"
    ],

    "Art and Culture of Jamshedpur": [
      "/images/art/art1.jpg",
      "/images/art/art2.jpg",
      "/images/art/art3.jpg",
      "/images/art/art4.jpg"
    ],

    "Jamshedpur Cuisine, Festivals and Travel Experience": [
      "/images/food/food1.jpg",
      "/images/food/food2.jpg",
      "/images/food/food3.jpg"
    ],

    "Landmarks and Tourist Attractions of Jamshedpur": [
      "/images/place/place1.jpg",
      "/images/place/place2.jpg",
      "/images/place/place3.jpg",
      "/images/place/place4.jpg"
    ],

    "Jamshedpur Today: A Modern Green Smart City": [
      "/images/modern/modern1.jpg",
      "/images/modern/modern2.jpg"
    ]
  };

  const sectionImages = images[section.section_title] || [];

  const paragraphs = section.content
    .split("\n\n")
    .filter((p) => p.trim() !== "");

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
          marginBottom: "35px",
          fontWeight: "bold",
          fontSize: "15px",
        }}
      >
        ← Back to History
      </button>

      <div
        style={{
          maxWidth: "1100px",
          margin: "0 auto",
        }}
      >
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
          {section.section_title}
        </h1>

        {paragraphs.map((para, index) => (
          <React.Fragment key={index}>
            <div
              style={{
                background: "#ffffff",
                padding: "30px",
                borderRadius: "18px",
                border: "1px solid rgba(0,149,182,0.15)",
                boxShadow: "0 8px 25px rgba(0,0,0,0.06)",
                marginBottom: "25px",
              }}
            >
              <p
                style={{
                  lineHeight: "2",
                  fontSize: "18px",
                  color: "#333",
                }}
              >
                {para}
              </p>
            </div>

            {(index + 1) % 2 === 0 &&
              sectionImages[Math.floor(index / 2)] && (
                <div
                  style={{
                    textAlign: "center",
                    margin: "40px 0",
                  }}
                >
                  <img
                    src={sectionImages[Math.floor(index / 2)]}
                    alt=""
                    style={{
                      width: "80%",
                      maxWidth: "650px",
                      borderRadius: "16px",
                      border: "2px solid rgba(0,149,182,0.2)",
                      boxShadow: "0 10px 25px rgba(0,0,0,0.10)",
                    }}
                  />
                </div>
              )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export default HistoryDetailPage;