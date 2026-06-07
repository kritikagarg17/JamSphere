import React, { useState } from "react";

function TripPlannerPage({ onBack }) {
  const [budget, setBudget] = useState("");
  const [days, setDays] = useState("");

  const [priority1, setPriority1] = useState("");
  const [priority2, setPriority2] = useState("");
  const [priority3, setPriority3] = useState("");

  const [style, setStyle] = useState("Balanced");

  const [trip, setTrip] = useState([]);
  const [totalCost, setTotalCost] = useState(0);
  const [averageRating, setAverageRating] = useState(0);

  const generateTrip = async () => {
    if (
      !budget ||
      !days ||
      !priority1 ||
      !priority2 ||
      !priority3
    ) {
      alert("Please fill all fields");
      return;
    }

    try {
      const response = await fetch(
        "http://127.0.0.1:5000/generate-trip",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            budget: Number(budget),
            days: Number(days),
            priorities: [
              priority1,
              priority2,
              priority3
            ],
            style
          }),
        }
      );

      const data = await response.json();

      setTrip(data.trip || []);
      setTotalCost(data.total_cost || 0);
      setAverageRating(data.average_rating || 0);

    } catch (error) {
      console.error(error);
      alert("Failed to generate trip");
    }
  };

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
        }}
      >
        ← Back
      </button>

      <h1
        style={{
          color: "#0095B6",
          fontFamily:
            "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
          marginBottom: "30px",
        }}
      >
        TRIP PLANNER
      </h1>

      <div
        style={{
          maxWidth: "550px",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
        }}
      >
        <input
          type="number"
          placeholder="Enter Budget (₹)"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        />

        <input
          type="number"
          placeholder="Number of Days"
          value={days}
          onChange={(e) => setDays(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        />

        <select
          value={priority1}
          onChange={(e) => setPriority1(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        >
          <option value="">Priority 1</option>
          <option value="Nature">Nature</option>
          <option value="Park">Park</option>
          <option value="Religious">Religious</option>
          <option value="Museum">Museum</option>
          <option value="Sports">Sports</option>
          <option value="Shopping">Shopping</option>
          <option value="Zoo">Zoo</option>
          <option value="Amusement">Amusement</option>
        </select>

        <select
          value={priority2}
          onChange={(e) => setPriority2(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        >
          <option value="">Priority 2</option>
          <option value="Nature">Nature</option>
          <option value="Park">Park</option>
          <option value="Religious">Religious</option>
          <option value="Museum">Museum</option>
          <option value="Sports">Sports</option>
          <option value="Shopping">Shopping</option>
          <option value="Zoo">Zoo</option>
          <option value="Amusement">Amusement</option>
        </select>

        <select
          value={priority3}
          onChange={(e) => setPriority3(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        >
          <option value="">Priority 3</option>
          <option value="Nature">Nature</option>
          <option value="Park">Park</option>
          <option value="Religious">Religious</option>
          <option value="Museum">Museum</option>
          <option value="Sports">Sports</option>
          <option value="Shopping">Shopping</option>
          <option value="Zoo">Zoo</option>
          <option value="Amusement">Amusement</option>
        </select>

        <select
          value={style}
          onChange={(e) => setStyle(e.target.value)}
          style={{
            padding: "15px",
            borderRadius: "10px",
            border: "1px solid #0095B6",
          }}
        >
          <option value="Budget">Budget</option>
          <option value="Balanced">Balanced</option>
          <option value="Premium">Premium</option>
        </select>

        <button
          onClick={generateTrip}
          style={{
            background: "#0095B6",
            color: "#fff",
            border: "none",
            padding: "15px",
            borderRadius: "10px",
            cursor: "pointer",
            fontWeight: "bold",
          }}
        >
          Generate Trip
        </button>
      </div>

    {trip.length > 0 && (
  <div
    style={{
      marginTop: "50px",
    }}
  >
    <h2
      style={{
        color: "#0095B6",
        marginBottom: "25px",
        fontFamily:
          "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
      }}
    >
      YOUR ITINERARY
    </h2>

    {trip.map((dayPlan) => (
      <div
        key={dayPlan.day}
        style={{
          background: "#ffffff",
          border: "2px solid #0095B6",
          borderRadius: "16px",
          padding: "25px",
          marginBottom: "25px",
          boxShadow: "0 5px 15px rgba(0,0,0,0.08)",
        }}
      >
        <h2
          style={{
            color: "#0095B6",
            marginBottom: "20px",
          }}
        >
          DAY {dayPlan.day}
        </h2>

        {/* MORNING */}

        <div
          style={{
            padding: "15px",
            border: "1px solid #ddd",
            borderRadius: "10px",
            marginBottom: "15px",
          }}
        >
          <h3>🌅 Morning</h3>

          {dayPlan.morning ? (
            <>
              <p>
                <strong>
                  {dayPlan.morning.name}
                </strong>
              </p>

              <p>
                ⭐ Rating: {dayPlan.morning.rating}
              </p>

              <p>
                💰 Cost: ₹{dayPlan.morning.cost}
              </p>

              <p>
                📍 Category: {dayPlan.morning.category}
              </p>
            </>
          ) : (
            <p>No Morning Activity</p>
          )}
        </div>

        {/* AFTERNOON */}

        <div
          style={{
            padding: "15px",
            border: "1px solid #ddd",
            borderRadius: "10px",
            marginBottom: "15px",
          }}
        >
          <h3>☀️ Afternoon</h3>

          {dayPlan.afternoon ? (
            <>
              <p>
                <strong>
                  {dayPlan.afternoon.name}
                </strong>
              </p>

              <p>
                ⭐ Rating: {dayPlan.afternoon.rating}
              </p>

              <p>
                💰 Cost: ₹{dayPlan.afternoon.cost}
              </p>

              <p>
                📍 Category: {dayPlan.afternoon.category}
              </p>
            </>
          ) : (
            <p>No Afternoon Activity</p>
          )}
        </div>

        {/* EVENING */}

        <div
          style={{
            padding: "15px",
            border: "1px solid #ddd",
            borderRadius: "10px",
          }}
        >
          <h3>🌆 Evening</h3>

          {dayPlan.evening ? (
            <>
              <p>
                <strong>
                  {dayPlan.evening.name}
                </strong>
              </p>

              <p>
                ⭐ Rating: {dayPlan.evening.rating}
              </p>

              <p>
                💰 Cost: ₹{dayPlan.evening.cost}
              </p>

              <p>
                📍 Category: {dayPlan.evening.category}
              </p>
            </>
          ) : (
            <p>No Evening Activity</p>
          )}
        </div>
      </div>
    ))}

    <div
      style={{
        marginTop: "30px",
        padding: "20px",
        border: "2px solid #0095B6",
        borderRadius: "12px",
        background: "#f8fdff",
      }}
    >
      <h3>Total Cost: ₹{totalCost}</h3>
      <h3>Average Rating: {averageRating}</h3>
    </div>
  </div>
)}
    </div>
  );
}

export default TripPlannerPage;