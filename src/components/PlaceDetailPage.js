import React, { useEffect, useState } from "react";

function PlaceDetailPage({ place, onBack, onPlaceClick }) {
  const [recommendations, setRecommendations] = useState([]);

  useEffect(() => {
    if (!place) return;

    fetch(`http://127.0.0.1:5000/recommend/${place.id}`)
      .then((res) => res.json())
      .then((data) => setRecommendations(data))
      .catch((err) => console.log(err));
  }, [place]);

  if (!place) return null;

  const imageFolders = {
    "Jubilee Amusement Park": "amusementpark",
    "Dimna Lake": "dimnalake",
    "Dalma Wildlife Sanctuary": "dalmawildlife",
    "Tata Steel Zoological Park": "zoo",
    "Hudco Lake": "hudcolake",
    "Russi Mody Center for Excellence": "russimodi",
    "Bhubaneshwari Temple": "bhuvaneshwari",
    "Sir Dorabji Tata Park": "sirdorabji",
    "Tribal Culture Centre": "tribalculture",
    "Keenan Stadium": "keena",
    "JRD Tata Sports Complex": "jrdtata",
    "Golpahari Temple": "golpaharitemple",
    "P&M Hi-Tech City Centre Mall": "pmmall",
    "Rankini Mandir (Jadugoda)": "rankini",
    "St. Mary's Church": "stmarychurch",
    "Bhetia Park": "bhetiapark",
    "Marine Drive View Point": "marinedrive",
    "Parsee Fire Temple": "parsee",
    "Sakchi Masjid": "sakchimasjid",
    "Chandil Dam (Nearby Escape)": "chandildam"
  };

  const folder = imageFolders[place.name];

  const images = [
    `/images/${folder}/1.jpg`,
    `/images/${folder}/2.jpg`,
    `/images/${folder}/3.jpg`,
    `/images/${folder}/4.jpg`,
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#ffffff",
        color: "#000",
        padding: "40px",
        maxWidth: "1400px",
        margin: "0 auto",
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
          fontWeight: "bold",
          marginBottom: "30px",
          fontSize: "16px",
        }}
      >
        ← Back
      </button>

      <h1
        style={{
          color: "#0095B6",
          marginBottom: "15px",
          fontSize: "3.2rem",
          fontFamily:
            "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
        }}
      >
        {place.name}
      </h1>

      <h3
        style={{
          marginBottom: "20px",
          color: "#444",
          fontFamily: "Pacifico, cursive",
          fontWeight: "normal",
        }}
      >
        {place.category}
      </h3>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
          gap: "15px",
          marginBottom: "30px",
        }}
      >
        <div><strong>⭐ Rating:</strong> {place.rating}</div>
        <div><strong>📍 Location:</strong> {place.location}</div>
        <div><strong>🕒 Timings:</strong> {place.timings}</div>
        <div><strong>💰 Entry Fee:</strong> {place.entry_fee}</div>
      </div>

      <hr
        style={{
          margin: "35px 0",
          border: "none",
          borderTop: "2px solid #0095B6",
        }}
      />

      <p
        style={{
          lineHeight: "2",
          fontSize: "18px",
          color: "#333",
          marginBottom: "40px",
        }}
      >
        {place.description}
      </p>

      <h2
        style={{
          color: "#0095B6",
          marginBottom: "20px",
          fontFamily:
            "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
          fontSize: "2rem",
        }}
      >
        PHOTO GALLERY
      </h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 220px)",
          gap: "15px",
          marginBottom: "60px",
        }}
      >
        {images.map((img, index) => (
          <img
            key={index}
            src={img}
            alt={place.name}
            style={{
              width: "220px",
              height: "150px",
              objectFit: "cover",
              borderRadius: "12px",
              border: "2px solid rgba(0,149,182,0.2)",
              boxShadow: "0 5px 15px rgba(0,0,0,0.08)",
            }}
          />
        ))}
      </div>

      <h2
        style={{
          color: "#0095B6",
          marginBottom: "25px",
          fontFamily:
            "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
          fontSize: "2rem",
        }}
      >
        ✨ YOU MAY ALSO LIKE
      </h2>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))",
          gap: "20px",
        }}
      >
        {recommendations.map((item) => (
          <div
            key={item.id}
            onClick={() => onPlaceClick(item)}
            style={{
              background: "#ffffff",
              padding: "22px",
              borderRadius: "16px",
              border: "2px solid #000000",
              boxShadow: "0 8px 20px rgba(0,0,0,0.08)",
              cursor: "pointer",
              transition: "all 0.3s ease",
            }}
          >
            <h3
              style={{
                color: "#0095B6",
                marginBottom: "10px",
                fontFamily:
                  "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
              }}
            >
              {item.name}
            </h3>

            <p
              style={{
                color: "#333",
                marginBottom: "10px",
              }}
            >
              {item.category}
            </p>

            <p
              style={{
                color: "#000",
                fontWeight: "600",
              }}
            >
              ⭐ {item.rating}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default PlaceDetailPage;