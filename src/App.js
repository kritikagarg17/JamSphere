import React, { useState } from "react";
import LandingPage from "./components/LandingPage";
import HomePage from "./components/HomePage";
import HistoryPage from "./components/HistoryPage";
import HistoryDetailPage from "./components/HistoryDetailPage";
import PlaceDetailPage from "./components/PlaceDetailPage";
import TripPlannerPage from "./components/TripPlannerPage";

function App() {
  const [page, setPage] = useState("landing");
  const [selectedSection, setSelectedSection] = useState(null);
  const [selectedPlace, setSelectedPlace] = useState(null);

  if (page === "landing") {
    return (
      <LandingPage
        onExplore={() => setPage("home")}
      />
    );
  }

  if (page === "history") {
    return (
      <HistoryPage
        onBack={() => setPage("home")}
        onReadMore={(section) => {
          setSelectedSection(section);
          setPage("history-detail");
        }}
      />
    );
  }

  if (page === "history-detail") {
    return (
      <HistoryDetailPage
        section={selectedSection}
        onBack={() => setPage("history")}
      />
    );
  }

  if (page === "place-detail") {
    return (
      <PlaceDetailPage
        place={selectedPlace}
        onBack={() => setPage("home")}
        onPlaceClick={(place) => {
          setSelectedPlace(place);
          setPage("place-detail");
        }}
      />
    );
  }

  if (page === "trip-planner") {
    return (
      <TripPlannerPage
        onBack={() => setPage("home")}
      />
    );
  }

  return (
    <HomePage
      onHistoryClick={() => setPage("history")}
      onTripPlannerClick={() => setPage("trip-planner")}
      onPlaceClick={(place) => {
        setSelectedPlace(place);
        setPage("place-detail");
      }}
    />
  );
}

export default App;