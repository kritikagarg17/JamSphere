import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'

type Variant = 'primary' | 'secondary' | 'ghost'

const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-sans text-[0.95rem] font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60'

const variants: Record<Variant, string> = {
  primary: 'bg-leaf text-white shadow-soft hover:bg-leaf-deep',
  secondary: 'border border-leaf/50 bg-card text-leaf-deep hover:border-leaf-deep hover:bg-leaf-soft',
  ghost: 'text-leaf-deep hover:bg-leaf-soft',
}

function buttonClass(variant: Variant = 'primary', extra = '') {
  return `${base} ${variants[variant]} ${extra}`.trim()
}

type Common = { variant?: Variant; icon?: ReactNode; children: ReactNode; className?: string }

/** A button, or a router link styled as one when `to` is given. */
export function Button(props: Common & ({ to: string } | ComponentProps<'button'>)) {
  const { variant, icon, children, className } = props
  const cls = buttonClass(variant, className)
  const content = (
    <>
      {icon}
      <span>{children}</span>
    </>
  )
  if ('to' in props && props.to !== undefined) {
    return (
      <Link to={props.to} className={cls}>
        {content}
      </Link>
    )
  }
  const { variant: _v, icon: _i, className: _c, children: _ch, ...rest } = props as Common & ComponentProps<'button'>
  return (
    <button type="button" {...rest} className={cls}>
      {content}
    </button>
  )
}
