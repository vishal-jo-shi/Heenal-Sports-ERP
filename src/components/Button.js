export default function Button({ 
  children,           // The text inside the button (e.g., "Save Item")
  type = "button",    // "button" or "submit"
  variant = "primary",// "primary" or "success"
  fullWidth = true,
  className = "",     // For any extra layout adjustments
  ...props            // Captures onClick, disabled states, etc.
}) {
  
  // Core structural layout styles (We use inline style overrides to guarantee text visibility)
  const baseStyles = `${fullWidth ? "w-full" : "w-auto"} font-bold py-3 px-4 text-sm transition-all shadow-sm outline-none rounded-lg text-center cursor-pointer block select-none duration-150 active:scale-[0.98]`;

  // Dynamic background style variations mapping to your CSS theme variables
  const variantStyles = {
    primary: "bg-brand-primary hover:bg-brand-primary-hover focus:ring-2 focus:ring-brand-primary/50",
    success: "bg-brand-success hover:bg-brand-success-hover focus:ring-2 focus:ring-brand-success/50"
  };

  const combinedStyles = `${baseStyles} ${variantStyles[variant] || variantStyles.primary} ${className}`;

  return (
    <button 
      type={type} 
      className={combinedStyles} 
      style={{ color: '#ffffff', textColor: '#ffffff' }} // 🌟 Hard override to guarantee the text renders bright white
      {...props}
    >
      {children}
    </button>
  );
}
