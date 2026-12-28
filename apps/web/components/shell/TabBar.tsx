// SPDX-License-Identifier: Apache-2.0

"use client";

import { usePathname } from "next/navigation";
import { ReadyLink } from "@/components/ReadyLink";
import { useFlows } from "@/components/flows/FlowsProvider";
import { Icon, type IconName } from "@/components/ui/Icon";
import { place } from "@/lib/places";

const TABS = [place("wallet"), place("activity"), place("send"), place("receive")];

/** The bottom of a phone: the four screens people use most, and the rest behind one more. */
export function TabBar() {
  const pathname = usePathname();
  const { open } = useFlows();
  const found = TABS.findIndex(({ href }) => href === pathname);
  const at = found < 0 ? TABS.length : found;

  return (
    <nav
      aria-label="Screens"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.07] bg-carbon/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg seated:hidden"
    >
      <div className="relative mx-auto flex max-w-[560px]">
        <span aria-hidden className="absolute left-0 top-0 grid w-1/5 place-items-center transition-transform duration-[420ms] ease-glide motion-reduce:transition-none" style={{ transform: `translateX(${at * 100}%)` }}>
          <span className="h-[3px] w-8 rounded-b-pill transition-colors duration-300" style={{ background: TABS[at]?.hue ?? "#C4C4CA" }} />
        </span>
        {TABS.map(({ id, href, name, icon, hue }, index) => (
          <ReadyLink key={id} href={href} aria-current={index === at ? "page" : undefined} className={tab(index === at)}>
            <TabFace icon={icon} name={name} hue={index === at ? hue : undefined} />
          </ReadyLink>
        ))}
        <button type="button" onClick={() => open("more")} className={tab(at === TABS.length)}>
          <TabFace icon="more" name="More" />
        </button>
      </div>
    </nav>
  );
}

const tab = (on: boolean) => `flex h-16 w-1/5 flex-col items-center justify-center gap-1 text-[12px] font-medium transition active:scale-95 ${on ? "text-paper" : "text-ash"}`;

function TabFace({ icon, name, hue }: { icon: IconName; name: string; hue?: string }) {
  return (
    <>
      <span style={{ color: hue }}>
        <Icon name={icon} className="h-6 w-6" />
      </span>
      {name}
    </>
  );
}
