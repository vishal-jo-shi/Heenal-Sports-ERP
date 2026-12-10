export default function Button({ 
  children,           // The text inside the button (e.g., "Save Item")
  type = "button",    // "button" or "submit"
  variant = "primary",// "primary" or "success"
  fullWidth = true,
  className = "",     // For any extra layout adjustments
  ...props            // Captures onClick, disabled states, etc.
}) {
  
  // Core structural layout styles (We use inline style overrides to guarantee text visibility)
  const baseStyles = `${fullWidth ? "w-full" : "w-auto"} rounded-lg font-bold py-3 px-4 text-sm text-white transition-all shadow-sm outline-none text-center cursor-pointer block select-none duration-150 active:scale-[0.98]`;

  const variantStyles = {
    primary: "bg-indigo-600 hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-500/50",
    success: "bg-emerald-600 hover:bg-emerald-700 focus:ring-2 focus:ring-emerald-500/50"
  };

  const combinedStyles = `${baseStyles} ${variantStyles[variant] || variantStyles.primary} ${className}`;

  return (
    <button 
      type={type} 
      className={combinedStyles}
      {...props}
    >
      {children}
    </button>
  );
}
