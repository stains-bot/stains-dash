import { useEffect, useState } from "react";
import Silk from "./Silk";

/** The website's landing background: silk that fades as you scroll, soft glows down the page, and fine grain. */
export function Backdrop({ strength }: { strength: number }) {
  const [opacity, setOpacity] = useState(1);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setOpacity(Math.round((1 - Math.min(1, Math.max(0, window.scrollY / window.innerHeight))) * 100) / 100);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return (
    <div aria-hidden>
      {/* unmounted once it has faded out, so the shader stops running */}
      {opacity > 0 && <div className="silk" style={{ opacity: opacity * strength }}><Silk mouse={false} color="#4a577f" intensity={1.8} /></div>}
      <div className="glows"><i /><i /><i /><b className="grain" /></div>
    </div>
  );
}
