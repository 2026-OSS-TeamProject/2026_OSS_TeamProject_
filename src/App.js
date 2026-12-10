import React, { useEffect, useState } from "react";
import "./App.css";
import { Route, Routes, Navigate } from "react-router-dom";
import CampusRanking from "./pages/CampusRanking";
import CampusHome from "./pages/CampusHome";
import CampusLayout from "./components/CampusLayout";
import CampusDining from "./pages/CampusDining";
import CampusMenuDetail from "./pages/CampusMenuDetail";
import CampusMyReviews from "./pages/CampusMyReviews";
import Loader from "./components/Loader/Loader";
import { ThemeProvider } from "./themeContext";

function App() {

  const [preloader , setPreloader] = useState(false)

  useEffect(() =>{

    const t = setTimeout(() => {
    setPreloader(true)
  }, 0);

  return () => clearTimeout(t)

  },[])


  return (
    <ThemeProvider>
    {!preloader  ? <Loader />  :  <div className="">

        <Routes>
          <Route path="/" element={<Navigate to="/campus" replace />} />
          <Route path="/campus" element={<CampusLayout />}>
            <Route index element={<CampusHome />} />
            <Route path="dining" element={<CampusDining />} />
            <Route path="menu/:menuId" element={<CampusMenuDetail />} />
            <Route path="ranking" element={<CampusRanking />} />
            <Route path="reviews" element={<CampusMyReviews />} />
          </Route>
          <Route path="*" element={<Navigate to="/campus" replace />} />
        </Routes>
      </div>}
    </ThemeProvider>
  );
}

export default App;
