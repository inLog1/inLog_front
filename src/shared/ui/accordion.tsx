import * as React from "react"
import * as AccordionPrimitive from "@radix-ui/react-accordion"
import { ChevronDown } from "lucide-react"

import { cn } from "../../shared/lib/utils"

const Accordion = AccordionPrimitive.Root

const AccordionItem = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => (
  <AccordionPrimitive.Item
    ref={ref}
    className={cn(
      "border-b border-border/50 last:border-0", 
      className
    )}
    {...props}
  />
))
AccordionItem.displayName = "AccordionItem"

const AccordionTrigger = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger> & {
    actions?: React.ReactNode
  }
>(({ className, children, actions, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex items-center gap-2">
    {actions ? (
      <>
        <AccordionPrimitive.Trigger
          ref={ref}
          className={cn(
            "flex shrink-0 cursor-pointer items-center py-3 px-2 text-sm font-medium transition-all duration-200 rounded-md hover:bg-muted/50 hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            className
          )}
          {...props}
        >
          {children}
        </AccordionPrimitive.Trigger>
        {actions}
        <AccordionPrimitive.Trigger
          aria-label={typeof children === "string" ? children : undefined}
          className="flex flex-1 cursor-pointer items-center justify-end py-3 px-2 text-sm font-medium transition-all duration-200 rounded-md hover:bg-muted/50 hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&[data-state=open]>svg]:rotate-180"
        >
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-in-out" />
        </AccordionPrimitive.Trigger>
      </>
    ) : (
      <AccordionPrimitive.Trigger
        ref={ref}
        className={cn(
          "flex flex-1 cursor-pointer items-center justify-between py-3 px-2 text-sm font-medium transition-all duration-200 rounded-md hover:bg-muted/50 hover:no-underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&[data-state=open]>svg]:rotate-180",
          className
        )}
        {...props}
      >
        {children}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-in-out" />
      </AccordionPrimitive.Trigger>
    )}
  </AccordionPrimitive.Header>
))
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName

const AccordionContent = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content
    ref={ref}
    className="overflow-hidden"
    {...props}
  >
    <div className={cn(
      "pb-3 pt-1 px-2 transition-all duration-300 ease-in-out",
      "data-[state=open]:animate-in data-[state=closed]:animate-out",
      "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      "data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2",
      className
    )}>
      {children}
    </div>
  </AccordionPrimitive.Content>
))
AccordionContent.displayName = AccordionPrimitive.Content.displayName

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent }