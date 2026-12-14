import { Route, Routes } from "react-router-dom";

import { useRealtime } from "./lib/realtime";
import { Home } from "./screens/Home";
import { KidRewards } from "./screens/KidRewards";
import { KidRoutine } from "./screens/KidRoutine";
import { Parent } from "./screens/Parent";

export function App() {
  useRealtime();
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/kid/:profileId" element={<KidRoutine />} />
      <Route path="/kid/:profileId/rewards" element={<KidRewards />} />
      <Route path="/parent" element={<Parent />} />
    </Routes>
  );
}
