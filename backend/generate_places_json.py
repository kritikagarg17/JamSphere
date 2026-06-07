import json
import re

with open("places_raw.txt", "r", encoding="utf-8") as f:
    text = f.read()

places = []
blocks = re.split(r"\n(?=\d+\.)", text.strip())

for block in blocks:
    lines = [line.strip() for line in block.split("\n") if line.strip()]

    if not lines:
        continue

    place = {}

    place["id"] = int(lines[0].split(".")[0])
    place["name"] = lines[0].split(". ", 1)[1]

    for line in lines[1:]:
        if line.startswith("Category:"):
            place["category"] = line.replace("Category:", "").strip()

        elif line.startswith("Description:"):
            place["description"] = line.replace("Description:", "").strip()

        elif line.startswith("Location:"):
            place["location"] = line.replace("Location:", "").strip()

        elif line.startswith("Timings:"):
            place["timings"] = line.replace("Timings:", "").strip()

        elif line.startswith("Entry Fee:"):
            place["entry_fee"] = line.replace("Entry Fee:", "").strip()

        elif line.startswith("Rating:"):
            rating = line.replace("Rating:", "").replace("/5", "").strip()
            place["rating"] = float(rating)

    places.append(place)

with open("places.json", "w", encoding="utf-8") as f:
    json.dump(places, f, indent=2, ensure_ascii=False)

print("places.json created successfully!")