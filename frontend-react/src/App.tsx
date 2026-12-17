import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppFrame } from './components/AppFrame';
import { ConnectionProvider } from './context/ConnectionContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { DemandForecasting } from './pages/DemandForecasting';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { Explainability } from './pages/Explainability';
import { PricingOptimization } from './pages/PricingOptimization';
import { RevenueSimulation } from './pages/RevenueSimulation';
import { SystemHealth } from './pages/SystemHealth';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <ConnectionProvider>
            <AppFrame>
              <Routes>
                <Route path="/" element={<ExecutiveDashboard />} />
                <Route path="/pricing" element={<PricingOptimization />} />
                <Route path="/forecast" element={<DemandForecasting />} />
                <Route path="/simulation" element={<RevenueSimulation />} />
                <Route path="/explainability" element={<Explainability />} />
                <Route path="/health" element={<SystemHealth />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AppFrame>
          </ConnectionProvider>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
