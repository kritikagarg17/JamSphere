import json
import pandas as pd

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.cluster import KMeans

# Load places

with open("places.json", "r", encoding="utf-8") as f:
    places = json.load(f)

df = pd.DataFrame(places)

# Combine category + description

df["text"] = (
    df["category"] + " " + df["description"]
)

# Convert text into vectors

vectorizer = TfidfVectorizer(
    stop_words="english"
)

X = vectorizer.fit_transform(df["text"])

# K-Means

kmeans = KMeans(
    n_clusters=5,
    random_state=42,
    n_init=10
)

df["cluster"] = kmeans.fit_predict(X)

# Save clusters

df.to_json(
    "clustered_places.json",
    orient="records",
    indent=2
)

print(df[["name", "cluster"]])
print("\nModel training complete.")