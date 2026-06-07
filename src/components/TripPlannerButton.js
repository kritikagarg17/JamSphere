import React from "react";

function TripPlannerButton({ onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        position: "fixed",
        right: "30px",
        bottom: "115px",
        width: "62px",
        height: "62px",
        borderRadius: "50%",
        border: "2px solid #000",
        background: "#fff",
        cursor: "pointer",
        zIndex: 199,
        overflow: "hidden",
        boxShadow: "0 8px 20px rgba(0,0,0,0.25)",
        transition: "0.3s",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "scale(1.08)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "scale(1)";
      }}
    >
      <img
        src="/images/trip.jpg"
        alt="Trip Planner"
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
    </button>
  );
}

export default TripPlannerButton;