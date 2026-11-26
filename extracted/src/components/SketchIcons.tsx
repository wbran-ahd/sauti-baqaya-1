import React from "react";

export function JamaBundleHandIcon({
  className = "w-14 h-12",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 110 88"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="جمع"
    >
      {/* کف / آستین */}
      <path
        d="M12 52L25 46L33 65L20 71L12 52Z"
        fill="#ECE8F2"
        stroke="#272235"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="62" r="2.1" fill="#272235" />
      {/* ہاتھ */}
      <path
        d="M27 49C34 45 41 42 50 43L67 43C71 43 72 47 68 48L54 49"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M52 48L89 44C93 43.6 95 47.2 91 49.5L73 57C64 61 54 63 43 62L32 62"
        fill="#EFEBF6"
        stroke="#272235"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* ہتھیلی کی ہلکی شیڈنگ */}
      <path
        d="M36 58C47 59 59 57 71 52"
        stroke="#6B647D"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* نوٹوں کا بنڈل */}
      <path
        d="M39 30L81 26L86 30L86 41L41 42L37 38L39 30Z"
        fill="#F5F3F9"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* بنڈل کے اوپر اٹھتا ہوا کونا */}
      <path
        d="M66 27L78 19L83 26"
        fill="#E5E0EE"
        stroke="#272235"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* بنڈل کی پرتیں */}
      <path
        d="M38 33.5L85 32.5M39 37.5L85 36.5"
        stroke="#272235"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* بنڈل کے گرد کاغذی پٹی (بینڈ) */}
      <path
        d="M54 28.5L62 28L63 41.5L55 41.8L54 28.5Z"
        fill="#DDD7E8"
        stroke="#272235"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KharchaTransferHandsIcon({
  className = "w-14 h-12",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 110 92"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="خرچ"
    >
      {/* اوپر والا ہاتھ جو نوٹ دے رہا ہے */}
      <path
        d="M84 12L94 18L87 32L77 26L84 12Z"
        fill="#ECE8F2"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="85" cy="24" r="1.9" fill="#272235" />
      <path
        d="M81 16C72 15 63 16 55 20L46 25C43 27 45 31 49 30L61 26L70 29C74 30 78 29 81 26"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* پیچھے جھانکتے ہوئے نوٹ */}
      <path
        d="M42 35L68 29L74 49L48 56L42 35Z"
        fill="#E5E0EE"
        stroke="#272235"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M40 31L66 26L71 45L45 51L40 31Z"
        fill="#EFEBF6"
        stroke="#272235"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* سامنے والا مرکزی نوٹ */}
      <rect
        x="37"
        y="25"
        width="31"
        height="19"
        rx="1.5"
        fill="#F7F5FA"
        stroke="#272235"
        strokeWidth="2.2"
      />
      <rect
        x="40"
        y="28"
        width="25"
        height="13"
        stroke="#6B647D"
        strokeWidth="1.2"
      />
      {/* نوٹ کے درمیان پورٹریٹ/قائد نقش */}
      <ellipse
        cx="52.5"
        cy="34.5"
        rx="4.2"
        ry="5.2"
        fill="#E6E1EE"
        stroke="#272235"
        strokeWidth="1.5"
      />
      <path
        d="M49.5 31.5C51 30.2 54 30.2 55.5 31.5"
        stroke="#272235"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="51.3" cy="34" r="0.8" fill="#272235" />
      <circle cx="53.7" cy="34" r="0.8" fill="#272235" />

      {/* اوپر والے ہاتھ کا انگوٹھا نوٹ پکڑے ہوئے */}
      <path
        d="M56 23C60 22 65 23 67 26C64 28 59 28 56 26"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* نیچے والا ہاتھ جو وصول کر رہا ہے */}
      <path
        d="M18 66L28 61L35 76L25 81L18 66Z"
        fill="#ECE8F2"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="73" r="1.9" fill="#272235" />
      <path
        d="M30 63C37 59 44 58 52 59L61 59C64 59 64 62.5 60 63L50 64"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M33 74C43 75 53 73 63 68L74 62C77 60.5 75.5 57 72 58.5L57 65L45 66"
        fill="#EFEBF6"
        stroke="#272235"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BaqiWalletCoinsIcon({
  className = "w-14 h-12",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 110 94"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="بقایا"
    >
      {/* بٹوے سے اوپر جھانکتے ہوئے نوٹ */}
      <path
        d="M24 34L66 14L75 33L31 44L24 34Z"
        fill="#E6E1EE"
        stroke="#272235"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M31 35L74 20L80 37L34 45L31 35Z"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <circle cx="58" cy="29" r="3.2" stroke="#272235" strokeWidth="1.5" />

      {/* کھلا ہوا بٹوہ (بایاں اور دایاں حصہ) */}
      <rect
        x="18"
        y="36"
        width="68"
        height="40"
        rx="4"
        fill="#ECE8F2"
        stroke="#272235"
        strokeWidth="2.3"
      />
      {/* درمیان کی تہہ */}
      <line
        x1="52"
        y1="36"
        x2="52"
        y2="76"
        stroke="#272235"
        strokeWidth="2.1"
      />
      {/* بائیں جانب کارڈ سلاٹس */}
      <path
        d="M22 43H48V49H22V43Z"
        fill="#DFDAE8"
        stroke="#272235"
        strokeWidth="1.6"
      />
      <path
        d="M22 51H48V57H22V51Z"
        fill="#E7E2F0"
        stroke="#272235"
        strokeWidth="1.6"
      />
      {/* بائیں نیچے شناختی تصویر والا خانہ */}
      <rect
        x="22"
        y="60"
        width="26"
        height="13"
        rx="1.5"
        fill="#F7F5FA"
        stroke="#272235"
        strokeWidth="1.6"
      />
      <circle cx="35" cy="65.5" r="2.6" stroke="#272235" strokeWidth="1.4" />
      <path
        d="M30.5 72C31.5 69.5 38.5 69.5 39.5 72"
        stroke="#272235"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* دائیں جانب اندرونی جیب */}
      <rect
        x="56"
        y="41"
        width="25"
        height="30"
        rx="2"
        fill="#E5E0EE"
        stroke="#272235"
        strokeWidth="1.7"
      />
      {/* بٹوے کا بٹن والا اسٹریپ */}
      <path
        d="M78 52H90C92.5 52 94 54 94 56.5C94 59 92.5 61 90 61H78V52Z"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2.2"
      />
      <circle
        cx="88"
        cy="56.5"
        r="2.3"
        fill="#D5CFE0"
        stroke="#272235"
        strokeWidth="1.6"
      />

      {/* بٹوے کے نیچے بکھرے ہوئے سکے */}
      <ellipse
        cx="40"
        cy="81"
        rx="5.5"
        ry="3"
        fill="#E5E0EE"
        stroke="#272235"
        strokeWidth="2"
      />
      <ellipse
        cx="55"
        cy="80"
        rx="6"
        ry="3.2"
        fill="#F4F1F8"
        stroke="#272235"
        strokeWidth="2"
      />
      <ellipse
        cx="69"
        cy="81.5"
        rx="5.5"
        ry="2.9"
        fill="#DFDAE8"
        stroke="#272235"
        strokeWidth="2"
      />
      <ellipse
        cx="49"
        cy="86.5"
        rx="5.5"
        ry="2.9"
        fill="#ECE8F2"
        stroke="#272235"
        strokeWidth="2"
      />
    </svg>
  );
}
