import { useEffect, useState, type ReactNode } from 'react';
import { matchPath, Navigate, useLocation } from 'react-router-dom';
import { PageActiveContext } from '../hooks/useLiveRefresh';

interface CachedPage {
  path: string;
  element: ReactNode;
  keepAlive?: boolean;
}

interface VisitedPageCacheProps {
  pages: CachedPage[];
}

export default function VisitedPageCache({ pages }: VisitedPageCacheProps) {
  const { pathname } = useLocation();
  const activePage = pages.find(({ path }) => matchPath({ path, end: true }, pathname));
  const activePath = activePage?.path;
  const [visitedPaths, setVisitedPaths] = useState<Set<string>>(
    () => new Set(activePath ? [activePath] : []),
  );

  useEffect(() => {
    if (activePath) {
      setVisitedPaths((visited) => {
        if (visited.has(activePath)) return visited;
        return new Set(visited).add(activePath);
      });
    }
  }, [activePath]);

  if (!activePage) return <Navigate to="/" replace />;
  if (activePage.keepAlive === false) return <>{activePage.element}</>;

  return (
    <>
      {pages
        .filter(({ path, keepAlive }) => keepAlive !== false && (path === activePath || visitedPaths.has(path)))
        .map(({ path, element }) => (
          <div key={path} hidden={path !== activePath} aria-hidden={path !== activePath}>
            <PageActiveContext.Provider value={path === activePath}>
              {element}
            </PageActiveContext.Provider>
          </div>
        ))}
    </>
  );
}