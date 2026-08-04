const RESET = "\u001b[0m";
const COLORS = {
  blue: "\u001b[34m",
  green: "\u001b[32m",
  yellow: "\u001b[33m",
  red: "\u001b[31m",
  dim: "\u001b[2m"
} as const;

function write(color: keyof typeof COLORS, label: string, message: string): void {
  console.log(`${COLORS[color]}${label}${RESET} ${message}`);
}

export function info(message: string): void {
  write("blue", "INFO", message);
}

export function success(message: string): void {
  write("green", "SUCCESS", message);
}

export function warning(message: string): void {
  write("yellow", "WARNING", message);
}

export function error(message: string): void {
  write("red", "ERROR", message);
}

export function section(title: string): void {
  console.log(`\n${COLORS.dim}=== ${title} ===${RESET}`);
}

