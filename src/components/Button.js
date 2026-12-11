'use client';

export default function Button({
  children,
  type = 'button',
  variant = 'primary',
  size = 'md',
  fullWidth,
  disabled = false,
  loading = false,
  active = false,
  appearance = 'legacy',
  className = '',
  ...props
}) {
  const isModern = appearance === 'modern';
  const shouldFillWidth = fullWidth ?? !isModern;
  const legacyBaseStyles = `${shouldFillWidth ? 'w-full' : 'w-auto'} rounded-lg font-bold py-3 px-4 text-sm text-white transition-all shadow-sm outline-none text-center cursor-pointer block select-none duration-150 active:scale-[0.98]`;
  const modernBaseStyles = `
    inline-flex items-center justify-center rounded-lg font-bold transition-all duration-150
    focus:outline-none focus:ring-2 focus:ring-offset-2
    disabled:opacity-50 disabled:cursor-not-allowed
    active:scale-[0.98]
  `;
  const sizeStyles = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  };
  const legacyVariantStyles = {
    primary: 'bg-indigo-600 hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-500/50',
    success: 'bg-emerald-600 hover:bg-emerald-700 focus:ring-2 focus:ring-emerald-500/50',
  };
  const modernVariantStyles = {
    primary: active
      ? 'bg-blue-700 text-white ring-blue-500'
      : 'bg-blue-600 text-white hover:bg-blue-700 ring-blue-500',
    secondary: active
      ? 'bg-gray-700 text-white ring-gray-500'
      : 'bg-gray-600 text-white hover:bg-gray-700 ring-gray-500',
    success: active
      ? 'bg-green-700 text-white ring-green-500'
      : 'bg-green-600 text-white hover:bg-green-700 ring-green-500',
    danger: active
      ? 'bg-red-700 text-white ring-red-500'
      : 'bg-red-600 text-white hover:bg-red-700 ring-red-500',
    outline: active
      ? 'bg-gray-100 text-gray-900 ring-gray-500 border-gray-300'
      : 'bg-transparent text-gray-700 hover:bg-gray-50 ring-gray-500 border border-gray-300',
    ghost: active
      ? 'bg-gray-100 text-gray-900'
      : 'bg-transparent text-gray-700 hover:bg-gray-100',
  };
  const variantClass = isModern
    ? modernVariantStyles[variant]
    : legacyVariantStyles[variant] || legacyVariantStyles.primary;
  const combinedStyles = isModern
    ? `${modernBaseStyles} ${sizeStyles[size]} ${variantClass} ${shouldFillWidth ? 'w-full' : ''} ${className}`
    : `${legacyBaseStyles} ${variantClass} ${className}`;

  return (
    <button
      type={type}
      disabled={disabled || (isModern && loading)}
      className={combinedStyles}
      aria-busy={isModern ? loading : undefined}
      aria-pressed={isModern ? active : undefined}
      {...props}
    >
      {isModern && loading && (
        <svg className="animate-spin -ml-1 mr-2 h-4 w-4" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l-2.647z" />
        </svg>
      )}
      {children}
    </button>
  );
}
