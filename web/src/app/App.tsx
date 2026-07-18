import { Route, Routes } from 'react-router';
import { Layout } from '@/app/Layout';
import { HomePage } from '@/pages/HomePage';
import { CraftingPage } from '@/pages/CraftingPage';
import { MaterialsPage } from '@/pages/MaterialsPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/crafting" element={<CraftingPage />} />
        <Route path="/materials" element={<MaterialsPage />} />
      </Route>
    </Routes>
  );
}
