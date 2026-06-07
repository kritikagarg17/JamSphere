from flask import Flask, jsonify, request
from flask_cors import CORS
from rapidfuzz import process
import mysql.connector
import json
import pandas as pd
import numpy as np

app = Flask(__name__)
CORS(app)

# -----------------------------------
# MySQL Connection
# -----------------------------------

db = mysql.connector.connect(
    host="localhost",
    user="root",
    password="Your_Password",
    database="jamsphere"
)

# -----------------------------------
# Load places.json
# -----------------------------------

with open("places.json", "r", encoding="utf-8") as f:
    places = json.load(f)

# -----------------------------------
# Load clustered_places.json
# -----------------------------------

with open("clustered_places.json", "r", encoding="utf-8") as f:
    clustered_places = json.load(f)

# -----------------------------------
# History API
# -----------------------------------

@app.route("/history")
def get_history():

    cursor = db.cursor(dictionary=True)

    cursor.execute("""
        SELECT *
        FROM history_sections
        ORDER BY display_order
    """)

    data = cursor.fetchall()

    return jsonify(data)

# -----------------------------------
# Smart Search API
# -----------------------------------

@app.route("/search")
def search_places():

    query = request.args.get("q", "").strip()

    if not query:
        return jsonify([])

    place_names = [place["name"] for place in places]

    matches = process.extract(
        query,
        place_names,
        limit=5
    )

    results = []

    for match in matches:

        matched_name = match[0]

        for place in places:

            if place["name"] == matched_name:
                results.append(place)

    return jsonify(results)

# -----------------------------------
# Recommendation API
# -----------------------------------

@app.route("/recommend/<int:place_id>")
def recommend_places(place_id):

    current_place = None

    for place in clustered_places:

        if place["id"] == place_id:
            current_place = place
            break

    if current_place is None:
        return jsonify([])

    cluster_id = current_place["cluster"]

    recommendations = []

    for place in clustered_places:

        if (
            place["cluster"] == cluster_id
            and place["id"] != place_id
        ):
            recommendations.append(place)

    recommendations = recommendations[:4]

    return jsonify(recommendations)

# -----------------------------------
# Trip Planner API
# -----------------------------------

@app.route("/generate-trip", methods=["POST"])
def generate_trip():

    data = request.get_json()

    budget = int(data["budget"])
    days = int(data["days"])
    priorities = data["priorities"]
    style = data["style"]

    placeholders = ",".join(["%s"] * len(priorities))

    query = f"""
    SELECT *
    FROM trip_planner_places
    WHERE category IN ({placeholders})
    """

    df = pd.read_sql(
        query,
        db,
        params=priorities
    )

    if df.empty:
        return jsonify({
            "trip": [],
            "total_cost": 0,
            "average_rating": 0
        })

    # ----------------------------------
    # Travel Style Logic
    # ----------------------------------

    if style == "Budget":

        df = df.sort_values(
            by="avg_cost",
            ascending=True
        )

    elif style == "Premium":

        df = df.sort_values(
            by="rating",
            ascending=False
        )

    else:

        df["score"] = (
            df["rating"] * 10
            - (df["avg_cost"] / 100)
        )

        df = df.sort_values(
            by="score",
            ascending=False
        )

    # ----------------------------------
    # Budget Filtering
    # ----------------------------------

    selected_places = []
    total_cost = 0

    for _, row in df.iterrows():

        place_cost = int(
            row["avg_cost"] + row["entry_fee"]
        )

        if total_cost + place_cost <= budget:

            selected_places.append({
                "name": row["name"],
                "category": row["category"],
                "rating": float(row["rating"]),
                "cost": place_cost,
                "best_time": row["best_time"]
            })

            total_cost += place_cost

    # ----------------------------------
    # Create Time Slots
    # ----------------------------------

    morning_places = [
        p for p in selected_places
        if p["best_time"] == "Morning"
    ]

    afternoon_places = [
        p for p in selected_places
        if p["best_time"] == "Afternoon"
    ]

    evening_places = [
        p for p in selected_places
        if p["best_time"] == "Evening"
    ]

    # ----------------------------------
    # Day Wise Itinerary
    # ----------------------------------

    trip = []

    for day in range(1, days + 1):

        day_plan = {
            "day": day,
            "morning": None,
            "afternoon": None,
            "evening": None
        }

        if morning_places:
            day_plan["morning"] = morning_places.pop(0)

        if afternoon_places:
            day_plan["afternoon"] = afternoon_places.pop(0)

        if evening_places:
            day_plan["evening"] = evening_places.pop(0)

        trip.append(day_plan)

    # ----------------------------------
    # Average Rating
    # ----------------------------------

    average_rating = (
        np.mean(
            [p["rating"] for p in selected_places]
        )
        if selected_places
        else 0
    )

    return jsonify({
        "trip": trip,
        "total_cost": total_cost,
        "average_rating": round(
            float(average_rating),
            2
        ),
        "budget_remaining": budget - total_cost
    })
# -----------------------------------
# Run Flask
# -----------------------------------

if __name__ == "__main__":
    app.run(debug=True)