# JamSphere

### Smart Tourism & City Exploration Platform for Jamshedpur

JamSphere is a full-stack tourism platform designed specifically for **Jamshedpur, Jharkhand**, helping tourists and residents discover attractions, explore the city's history, receive intelligent recommendations, and plan personalized trips.

🚧 **Currently Under Active Development**

---

# Why JamSphere?

Jamshedpur is one of India's most important industrial cities and has a rich cultural, historical, religious, and tourism ecosystem.

However, visitors often struggle to:

- Discover important attractions
- Learn the historical significance of locations
- Plan trips within a specific budget
- Find places matching their interests
- Get personalized recommendations
- Explore the city efficiently

JamSphere aims to solve these problems through a single intelligent platform.

---

# Key Features

## 1. City Exploration

Explore popular tourist attractions across Jamshedpur.

### Implemented

- Place discovery interface
- Interactive navigation
- Detailed place information pages
- Tourism-focused user experience

---

## 2. Historical Knowledge Hub

A dedicated section that highlights the historical background of Jamshedpur.

### Implemented

- History articles stored in MySQL
- Dynamic history retrieval through Flask APIs
- Detailed history pages
- Structured historical content

---

## 3. Smart Search Engine

Allows users to find attractions even when search queries contain spelling mistakes.

### Implemented

- RapidFuzz-based fuzzy matching
- Intelligent place search
- Search suggestions
- Fast retrieval of tourist locations

---

## 4. Recommendation System

Machine Learning-powered tourist attraction recommendations.

### Implemented

- Tourist place clustering
- Similar attraction recommendations
- K-Means clustering model
- Personalized place suggestions

---

## 5. AI Trip Planner

Generates personalized itineraries based on user preferences.

### Implemented

- Budget-based planning
- Priority-based destination selection
- Travel style selection

Travel Styles:

- Budget
- Balanced
- Premium

### Current Features

- User budget input
- User priority selection
- Day-wise itinerary generation
- Morning activity planning
- Afternoon activity planning
- Evening activity planning
- Cost estimation
- Rating-based optimization

---

# Technologies Used

## Frontend

- React.js
- JavaScript
- HTML5
- CSS3

---

## Backend

- Python
- Flask
- REST APIs

---

## Database

- MySQL

---

## Machine Learning

- Pandas
- NumPy
- Scikit-Learn
- K-Means Clustering

---

## Search Engine

- RapidFuzz

---

# System Architecture

```text
User
  ↓
React Frontend
  ↓
Flask REST APIs
  ↓
MySQL Database
  ↓
Machine Learning Models
```

---

# Skills Demonstrated

This project showcases practical implementation of:

### Frontend Development

- React Components
- State Management
- Dynamic UI Rendering
- Responsive Design

### Backend Development

- Flask APIs
- API Integration
- JSON Processing
- Server-Side Logic

### Database Engineering

- MySQL
- Relational Database Design
- Query Optimization
- Data Management

### Machine Learning

- Recommendation Systems
- Clustering Algorithms
- Data Preprocessing
- Feature Engineering

### Artificial Intelligence

- Intelligent Trip Planning
- AI Tourist Assistant (In Progress)

---

# Project Structure

```text
JamSphere
│
├── backend
│   ├── app.py
│   ├── places.json
│   ├── clustered_places.json
│   ├── train_recommendation.py
│   └── generate_places_json.py
│
├── public
│   └── images
│
├── src
│   ├── components
│   │   ├── LandingPage
│   │   ├── HomePage
│   │   ├── HistoryPage
│   │   ├── HistoryDetailPage
│   │   ├── PlaceDetailPage
│   │   ├── TripPlannerPage
│   │   └── ChatbotWidget
│   │
│   ├── App.js
│   └── index.js
│
├── package.json
└── README.md
```

---

# Development Progress

## Completed

✅ Tourism Landing Page

✅ City Exploration Module

✅ Historical Knowledge Module

✅ Flask REST APIs

✅ Smart Search Engine

✅ Recommendation Engine

✅ MySQL Integration

✅ AI Trip Planner Prototype

---

## Currently Working On

🚧 AI Tourist Assistant

🚧 Seq2Seq Chatbot

🚧 NLP-Based Question Answering

🚧 Enhanced Recommendation System

🚧 Personalized Travel Experience

---

# Future Roadmap

### Phase 1

- Complete AI Tourist Assistant
- Integrate NLP Question Answering
- Improve recommendation quality

### Phase 2

- User Authentication
- Saved Trips
- Personalized User Profiles

### Phase 3

- Real-Time Travel Suggestions
- Advanced Analytics Dashboard
- Location-Aware Recommendations

---

# Screenshots

(Add screenshots of your application here)

### Landing Page

<img width="800" alt="Landing Page" src="screenshots/landing-page.png">

### Historical Knowledge Hub

<img width="800" alt="History Module" src="screenshots/history-page.png">

### Recommendation System

<img width="800" alt="Recommendation System" src="screenshots/recommendation-page.png">

### AI Trip Planner

<img width="800" alt="Trip Planner" src="screenshots/trip-planner.png">

---

# Author

### Kritika Garg

B.Tech Computer Science Student

Machine Learning • Artificial Intelligence • Full Stack Development

---

⭐ JamSphere is an ongoing project focused on combining Web Development, Machine Learning, and Artificial Intelligence to create a smarter tourism experience for Jamshedpur.