import type { JSX } from 'react';

/** trazados de luxy-mariposa-app.svg; cada reflejo comparte la bisagra de su ala. */
export function ButterflyArt(): JSX.Element {
  return <svg className="butterfly-body" viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id="butterfly-top-left" gradientUnits="userSpaceOnUse" x1="13" y1="12" x2="46" y2="56">
        <stop stopColor="#D2F9FF"/><stop offset=".49" stopColor="#73AEFF"/><stop offset="1" stopColor="#5446DA"/>
      </linearGradient>
      <linearGradient id="butterfly-top-right" gradientUnits="userSpaceOnUse" x1="11" y1="12" x2="40" y2="55">
        <stop stopColor="#EFE3FF"/><stop offset=".46" stopColor="#9E91FF"/><stop offset="1" stopColor="#594ADA"/>
      </linearGradient>
      <linearGradient id="butterfly-bottom" gradientUnits="userSpaceOnUse" x1="21" y1="85" x2="44" y2="55">
        <stop stopColor="#AABAFF"/><stop offset="1" stopColor="#5D4DE1"/>
      </linearGradient>
    </defs>
    <g transform="translate(3 5) scale(.94) rotate(-8 50 50)" stroke="#24254F" strokeOpacity=".55" strokeWidth="1.25" strokeLinejoin="round">
      <g className="butterfly-wing--left">
        <g className="butterfly-forewing">
          <path d="M45 51C36 33 23 19 6 13Q3 12 4 16L10 37C14 52 26 58 45 55Q47 55 45 51Z" fill="url(#butterfly-top-left)"/>
          <path d="M7.5 15.5C22 23 34 36 43.5 52.7C36 42 27 42 18 37C14 27 10.1 19.5 7.5 15.5Z" fill="#EDFFFF" fillOpacity=".29" stroke="none"/>
        </g>
        <g className="butterfly-hindwing">
          <path d="M44 60C32 59 20 62 17 70C13 80 22 88 30 85C34 84 35 81 36 78Q37 76 41 77C45 73 47 67 46 62Q45.5 60.5 44 60Z" fill="url(#butterfly-bottom)"/>
        </g>
      </g>
      <g className="butterfly-wing--right">
        <g className="butterfly-forewing">
          <path d="M45 51C36 33 23 19 6 13Q3 12 4 16L10 37C14 52 26 58 45 55Q47 55 45 51Z" fill="url(#butterfly-top-right)" transform="translate(100 0) scale(-1 1)"/>
          <path d="M92.5 15.5C78 23 66 36 56.5 52.7C64 42 73 42 82 37C86 27 89.9 19.5 92.5 15.5Z" fill="#FDF2FF" fillOpacity=".32" stroke="none"/>
        </g>
        <g className="butterfly-hindwing">
          <path d="M44 60C32 59 20 62 17 70C13 80 22 88 30 85C34 84 35 81 36 78Q37 76 41 77C45 73 47 67 46 62Q45.5 60.5 44 60Z" fill="url(#butterfly-bottom)" transform="translate(100 0) scale(-1 1)"/>
        </g>
      </g>
      <path d="M48.8 46C48.5 37 46.4 33.6 42.8 31M51.2 46C51.5 37 53.6 33.6 57.2 31" stroke="#8A88F4" strokeOpacity="1" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
      <path className="butterfly-abdomen" d="M50 42C53 42 54 46 53.7 54C53.4 64 52.3 74 50 80C47.7 74 46.6 64 46.3 54C46 46 47 42 50 42Z" fill="#7167EC"/>
    </g>
  </svg>;
}
