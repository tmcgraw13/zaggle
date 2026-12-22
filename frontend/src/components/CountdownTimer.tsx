import React, { useState, useEffect, useRef } from "react";

const TIME_LIMIT = 60; // seconds
const RADIUS = 21;
const CIRC = 2 * Math.PI * RADIUS;

interface CountdownTimerProps {
  startTime: string;
  onTimeUp?: () => void;
  onTick?: (timeLeft: number) => void;
}

const CountdownTimer: React.FC<CountdownTimerProps> = ({ startTime, onTimeUp, onTick }) => {
  const [timeLeft, setTimeLeft] = useState(TIME_LIMIT);
  const hasCalledTimeUp = useRef(false);

  useEffect(() => {
    // Reset the flag when startTime changes (new game)
    hasCalledTimeUp.current = false;
  }, [startTime]);

  useEffect(() => {
    const update = () => {
      const elapsed = Math.floor((Date.now() - new Date(startTime).getTime()) / 1000);
      const left = Math.max(TIME_LIMIT - elapsed, 0);
      setTimeLeft(left);
      onTick?.(left);
      if (left === 0 && !hasCalledTimeUp.current && onTimeUp) {
        hasCalledTimeUp.current = true;
        onTimeUp();
      }
    };
    update();
    const timerInterval = setInterval(update, 1000);
    return () => clearInterval(timerInterval);
  }, [startTime, onTimeUp, onTick]);

  const fraction = timeLeft / TIME_LIMIT;
  const color = timeLeft <= 5 ? "#FB7185" : timeLeft <= 10 ? "#FBBF24" : "#C6F432";

  return (
    <div className={`relative w-full h-full ${timeLeft <= 5 && timeLeft > 0 ? "animate-score-pop" : ""}`} key={timeLeft <= 5 ? timeLeft : "t"}>
      <svg viewBox="0 0 50 50" className="w-full h-full -rotate-90">
        <circle cx="25" cy="25" r={RADIUS} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <circle
          cx="25"
          cy="25"
          r={RADIUS}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={CIRC}
          strokeDashoffset={CIRC * (1 - fraction)}
          style={{ transition: "stroke-dashoffset 1s linear, stroke 0.3s" }}
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-black tabular-nums text-lg"
        style={{ color: timeLeft <= 10 ? color : "#fff" }}
        aria-label={`${timeLeft} seconds left`}
      >
        {timeLeft}
      </span>
    </div>
  );
};

export default CountdownTimer;
