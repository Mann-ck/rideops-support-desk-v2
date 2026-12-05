import { useRef, useState } from "react";

/** Loading / error / result state for one AI action. */
export function useAi<T>() {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0); // a slow, older request must not overwrite a newer one
  const run = async (job: () => Promise<T>) => {
    const id = ++latest.current;
    setData(null);
    setBusy(true);
    setError(null);
    try {
      const result = await job();
      if (id === latest.current) setData(result);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === latest.current) setBusy(false);
    }
  };
  const reset = () => {
    latest.current++;
    setBusy(false);
    setData(null);
    setError(null);
  };
  return { data, busy, error, run, reset };
}
