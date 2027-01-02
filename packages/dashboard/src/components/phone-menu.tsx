import { Drawer } from "@altpress/ui";
import type { ReactNode } from "react";

/**
 * The full menu on a phone (D-169): a sheet that slides over the page from the left, opened by
 * "More". Escape, the close button and a tap outside close it, and the focus goes back to "More".
 * The menu itself is the same one the side menu shows on a wide screen.
 */
export function PhoneMenu({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="lg:hidden">
      <Drawer open={open} title="Menu" onClose={onClose} side="left" closeLabel="Close menu" flush>
        {children}
      </Drawer>
    </div>
  );
}
