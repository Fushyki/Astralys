import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from './app/Toaster';
import { PlanilhaGate } from './app/PlanilhaGate';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import './index.css';
import { installDeployRecovery } from './app/reloadOnce';
import { installImageRetry } from './app/retryImages';
import { wakeServer } from './online/api';
import { ONLINE_ENABLED } from './online/config';

installDeployRecovery();
installImageRetry();
// O servidor da galeria (Render gratuito) dorme sem uso: acorda já na abertura do site, não só ao entrar na Comunidade.
if (ONLINE_ENABLED) wakeServer().catch(() => undefined);
// As fontes do index.html entram sem travar a primeira pintura; ligadas aqui porque a CSP não aceita `onload` na página.
document.getElementById('fontes')?.setAttribute('media', 'all');

// O editor (e os ~1 MB de dados do jogo) só é baixado quando a rota é aberta.
const ProjectLayout = lazy(() => import('./app/ProjectLayout'));
const Equipe = lazy(() => import('./screens/Equipe'));
const Personagem = lazy(() => import('./screens/Personagem'));
const Rotacao = lazy(() => import('./screens/Rotacao'));
const Armas = lazy(() => import('./screens/Armas'));
const Recarga = lazy(() => import('./screens/Recarga'));
const RecargaLivre = lazy(() => import('./screens/RecargaLivre'));
const Vault = lazy(() => import('./screens/Vault'));
const Comparar = lazy(() => import('./screens/Comparar'));
const Simular = lazy(() => import('./screens/Simular'));
const Inicio = lazy(() => import('./screens/Inicio'));
const Card = lazy(() => import('./screens/Card'));
const CardRanking = lazy(() => import('./screens/CardRanking'));
const NovoTime = lazy(() => import('./screens/NovoTime'));
const Publico = lazy(() => import('./screens/Publico'));
const Otimizador = lazy(() => import('./screens/Otimizador'));
const Inventario = lazy(() => import('./screens/Inventario'));
const Scanner = lazy(() => import('./screens/Scanner'));
const Comunidade = lazy(() => import('./screens/Comunidade'));
const Personagens = lazy(() => import('./screens/Personagens'));

/** Rotas da versão anterior: mandam para as telas novas. */
const To = ({ to }: { to: (id: string) => string }) => {
  const { id = 'exemplo' } = useParams();
  return <Navigate to={to(id)} replace />;
};

/** Links antigos `/comparar?a=&b=` seguem valendo: a query vai junto. */
const OldCompare = () => <Navigate to={`/simular/times${useLocation().search}`} replace />;

const queryClient = new QueryClient();
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Failed to find root DOM element with id "root". Verify index.html contains <div id="root"></div>.');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PlanilhaGate>
        <Routes>
          <Route path="/rotacao" element={<Navigate to="/vault" replace />} />
          <Route path="/rotacao/:id" element={<To to={(id) => `/projeto/${id}/rotacao`} />} />
          <Route path="/rotacao/:id/card" element={<To to={(id) => `/card/${id}`} />} />
          <Route path="/rotacao/:id/recarga" element={<To to={(id) => `/projeto/${id}/recarga`} />} />
          <Route path="/comparar" element={<OldCompare />} />
          <Route path="/simular" element={<Suspense fallback={null}><Simular /></Suspense>} />
          <Route path="/simular/times" element={<Suspense fallback={null}><Comparar /></Suspense>} />
          <Route
            path="/projeto/:id"
            element={
              <Suspense fallback={null}>
                <ProjectLayout />
              </Suspense>
            }
          >
            <Route index element={<Suspense fallback={null}><Equipe /></Suspense>} />
            <Route path="personagem/:nome" element={<Suspense fallback={null}><Personagem /></Suspense>} />
            <Route path="rotacao" element={<Suspense fallback={null}><Rotacao /></Suspense>} />
            <Route path="armas/:nome?" element={<Suspense fallback={null}><Armas /></Suspense>} />
            <Route path="recarga" element={<Suspense fallback={null}><Recarga /></Suspense>} />
            <Route path="time" element={<Navigate to="../rotacao" replace />} />
            <Route path="otimizador/:nome?" element={<Suspense fallback={null}><Otimizador /></Suspense>} />
          </Route>
          <Route path="/card/ranking" element={<Suspense fallback={null}><CardRanking /></Suspense>} />
          <Route path="/card/:id" element={<Suspense fallback={null}><Card /></Suspense>} />
          <Route path="/p/:id" element={<Suspense fallback={null}><Publico /></Suspense>} />
          <Route path="/novo" element={<Suspense fallback={null}><NovoTime /></Suspense>} />
          <Route path="/vault" element={<Suspense fallback={null}><Vault /></Suspense>} />
          <Route path="/times" element={<Navigate to="/vault" replace />} />
          <Route path="/inventario" element={<Suspense fallback={null}><Inventario /></Suspense>} />
          <Route path="/comunidade" element={<Suspense fallback={null}><Comunidade /></Suspense>} />
          <Route path="/scanner" element={<Suspense fallback={null}><Scanner /></Suspense>} />
          <Route path="/personagens" element={<Suspense fallback={null}><Personagens /></Suspense>} />
          <Route path="/otimizador" element={<Navigate to="/personagens" replace />} />
          <Route path="/recarga" element={<Suspense fallback={null}><RecargaLivre /></Suspense>} />
          <Route path="/" element={<Suspense fallback={null}><Inicio /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </PlanilhaGate>
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
