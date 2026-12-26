"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

/**
 * A picture that comes into focus as it loads (served at quality 88, see
 * next.config.ts): blurred and a little larger,
 * then sharp (next/image calls onLoad for a picture already in the cache too).
 * With reduced motion it simply appears (the page's reduced-motion rule
 * shortens every transition).
 */
export default function GuideImage({ className = "", onLoad, alt, quality = 88, ...props }: ImageProps) {
  const [loaded, setLoaded] = useState(false);
  return (
    <Image
      {...props}
      alt={alt}
      quality={quality}
      onLoad={(event) => {
        setLoaded(true);
        onLoad?.(event);
      }}
      className={`${className} transition-[filter,transform,opacity] duration-[1100ms] ease-(--ease-glass) ${
        loaded ? "scale-100 opacity-100 blur-0" : "scale-[1.04] opacity-70 blur-xl"
      }`}
    />
  );
}
