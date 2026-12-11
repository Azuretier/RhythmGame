import { itemColor } from '@/lib/minecraft-console/catalog';
import { blockIcon } from '@/lib/minecraft-console/item-icons';
import styles from './Game.module.css';

/** Original pixel drawings; no extracted game artwork. */
export function ItemIcon({ item }: { item: string }) {
  const color = itemColor(item);
  let drawing;
  if (/pickaxe|axe|shovel|sword/.test(item)) {
    drawing = <><path fill="#49301c" d="M2 12h2v-2h2V8h2V6h2v3H8v2H6v2H4v2H2z"/><path fill="#b08b51" d="M3 12h2v-2h2V8h2v1H8v2H6v2H4v1H3z"/><path fill={color} stroke="#343936" strokeWidth=".5" d={item.includes('sword') ? 'M8 6V4h2V2h4v4h-2v2h-2v2H8z' : item.includes('shovel') ? 'M8 3l3-2 4 4-2 3h-3L8 6z' : item.includes('pickaxe') ? 'M3 2h8v2h3v6h-2V6h-2V4H3z' : 'M6 2h6v2h2v4h-4V6H6z'}/></>;
  } else if (item === 'stick') drawing = <><path stroke="#49301e" strokeWidth="4" d="M4 13L12 3"/><path stroke="#b99055" strokeWidth="2" d="M4 12L11 3"/></>;
  else if (/torch/.test(item)) drawing = <><path fill="#9b7140" d="M7 7h3v8H7z"/><path fill={item.includes('redstone')?'#ef3932':'#ffa72e'} d="M5 2h6v6H5z"/><path fill="#fff2a6" d="M7 1h2v5H7z"/></>;
  else if (/chestplate/.test(item)) drawing = <path fill={color} stroke="#3d4d51" d="M3 2h3v3h4V2h3l2 5-3 1v6H4V8L1 7z"/>;
  else if (/helmet/.test(item)) drawing = <path fill={color} stroke="#3d4d51" d="M3 4h10v9h-3V9H6v4H3z"/>;
  else if (/leggings/.test(item)) drawing = <path fill={color} stroke="#3d4d51" d="M3 3h10v11H9V7H7v7H3z"/>;
  else if (/boots/.test(item)) drawing = <path fill={color} stroke="#3d4d51" d="M3 3h4v10H1v-3h2zM10 3h4v7h1v3h-5z"/>;
  else if (/redstone/.test(item)) drawing = <><path fill="#7e1416" d="M3 9h3V6h3V3h3v6h2v4H3z"/><path fill="#f3493d" d="M5 10h3V7h3v4H5z"/></>;
  else if (item === 'rail') drawing = <><path stroke="#675237" strokeWidth="2" d="M3 5h10M3 9h10M3 13h10"/><path stroke="#c7c8bc" strokeWidth="2" d="M4 2v13M12 2v13"/></>;
  else if (item === 'painting') drawing = <><path fill="#8e6034" d="M1 2h14v12H1z"/><path fill="#aec6cc" d="M3 4h10v8H3z"/><path fill="#729646" d="M3 10l3-3 2 2 2-3 3 4v2H3z"/></>;
  else if (/bread/.test(item)) drawing = <><path fill="#674420" d="M1 7l3-4h9l2 4v5H1z"/><path fill="#c8994d" d="M2 7l3-3h7l2 3v3H2z"/><path stroke="#f0c77d" d="M5 5v3M9 5v3M12 6v2"/></>;
  else if (item === 'apple') drawing = <><path fill="#b83229" stroke="#5e221c" d="M2 5h4l2 1 2-1h4v6l-3 4H5l-3-4z"/><path fill="#cf5840" d="M3 6h3v5H3z"/><path fill="#5b7737" d="M8 2h5v2H9v2H7V1h2z"/></>;
  else if (/beef|pork|chicken/.test(item)) drawing = <><path fill="#843f31" d="M3 4h8l3 3v5l-3 2H4l-2-3V7z"/><path fill="#d76b54" d="M4 5h6l3 3v3H9l-3 2-3-3z"/><path fill="#efb199" d="M5 6h2v3H5zM10 8h2v3h-2z"/></>;
  else if (item.endsWith('_log')) drawing = <><path fill="#705035" d="M2 3h12v11H2z"/><path fill="#b38e59" d="M2 2h12v5H2z"/><path fill="none" stroke="#6b482a" d="M4 3h8v2H4zM4 8v5M8 8v5M12 8v5"/></>;
  else if (item.endsWith('_planks')) drawing = <><path fill={color} stroke="#543c26" d="M1 2h14v12H1z"/><path stroke="#664b30" d="M2 6h12M2 10h12M6 2v4M10 6v4M5 10v4"/><path stroke="#d5b37b" d="M2 3h12M2 7h12M2 11h12"/></>;
  else if (item === 'crafting_table') drawing = <><path fill="#845434" d="M1 2h14v13H1z"/><path fill="#c29b63" d="M2 3h12v5H2zM3 9h3v5H3zM10 9h3v5h-3z"/><path stroke="#583520" d="M2 5h12M6 3v5M10 3v5"/></>;
  else if (/chest/.test(item)) drawing = <><path fill="#af7934" stroke="#53391e" d="M1 3h14v11H1z"/><path stroke="#53391e" d="M1 7h14"/><path fill="#d5d0b7" d="M7 6h2v4H7z"/></>;
  else if (item === 'furnace') drawing = <><path fill="#8c8d86" stroke="#444" d="M1 2h14v13H1z"/><path fill="#363833" d="M4 4h8v3H4zM3 10h10v3H3z"/><path fill="#adada2" d="M2 8h12v1H2z"/></>;
  else if (/bucket/.test(item)) drawing = <><path fill="#bcbec1" stroke="#444" d="M2 4h12l-2 10H4z"/><path fill={item.includes('water') ? '#3779dc' : item.includes('lava') ? '#e77619' : '#4e5159'} d="M4 5h8l-1 4H5z"/><path stroke="#eee" d="M4 10l1 2h5"/></>;
  else if (/ingot/.test(item)) drawing = <><path fill={color} stroke="#424039" d="M1 9l4-5h7l3 5-3 3H4z"/><path fill="#fff" opacity=".4" d="M2 9l4-4h6l2 4z"/></>;
  else if (item === 'flint_and_steel') drawing = <><path fill="none" stroke="#575b5e" strokeWidth="3" d="M6 3L2 9l4 4 4-2V8"/><path stroke="#bfc0b9" d="M6 3L3 9l3 3"/><path fill="#303340" d="M10 4l3-2 2 6-4 2-2-3z"/></>;
  else if (/coal|charcoal|flint|diamond|emerald/.test(item)) drawing = <><path fill={color} stroke="#292b30" d="M3 5l5-3 5 3 1 6-5 3-6-2z"/><path fill="#fff" opacity=".24" d="M4 6l4-2 3 2-5 3z"/></>;
  else if (item === 'leather') drawing = <path fill="#996031" stroke="#51371f" d="M3 2h3l2 2 3-2h2v4l-2 3 2 4-4 2-3-2-3 1-1-4 3-3z"/>;
  else if (/sapling/.test(item)) drawing = <><path fill="#776036" d="M7 7h2v8H7zM4 9h3v2H4z"/><path fill="#39743d" d="M4 2h8v3h3v4H9v2H5V8H2V5h2z"/><path fill="#61a347" d="M4 3h6v2H4zM10 6h3v2h-3z"/></>;
  else if (/fence/.test(item)) drawing = <><path stroke="#5b3e22" strokeWidth="3" d="M4 2v13M12 2v13M2 6h12M2 10h12"/><path stroke="#b48b50" d="M4 2v13M12 2v13M2 5h12M2 9h12"/></>;
  else if (/trapdoor/.test(item)) drawing = <><path fill="#9e733c" stroke="#553a24" d="M2 3h12v11H2z"/><path fill="#4a3827" d="M4 5h3v3H4zM9 5h3v3H9zM4 10h3v2H4zM9 10h3v2H9z"/></>;
  else if (/door/.test(item)) drawing = <><path fill="#ae844d" stroke="#62472c" d="M4 1h8v14H4z"/><path fill="#544532" d="M5 3h2v4H5zM9 3h2v4H9z"/><path stroke="#725332" d="M6 9v4M10 9v4"/><path fill="#333" d="M10 8h1v1h-1z"/></>;
  else if (item === 'bed' || item.endsWith('_bed')) drawing = <><path fill="#775632" d="M1 8h14v5H1zM2 12h2v3H2zM12 12h2v3h-2z"/><path fill="#b9362b" d="M1 6l9-4 5 3v4L5 13l-4-2z"/><path fill="#e8e3d5" d="M10 2l5 3-4 2-5-3z"/></>;
  else if (item === 'lever') drawing = <><path fill="#777" stroke="#444" d="M1 11l6-3 8 3-7 4z"/><path stroke="#5b3b22" strokeWidth="4" d="M8 10L12 2"/><path stroke="#b38c51" strokeWidth="2" d="M8 10L12 2"/></>;
  else if (item === 'ladder') drawing = <path fill="none" stroke="#b38c51" strokeWidth="2" d="M3 1v14M13 1v14M3 3h10M3 7h10M3 11h10"/>;
  else if (item.endsWith('_stairs')) drawing = <><path fill={color} stroke="#554c3b" strokeWidth=".6" d="M1 10l5-3V3l5-2 4 3v9l-9 3-5-3z"/><path fill="#fff" opacity=".25" d="M6 3l5-2 4 3-9 3zM1 10l5-3 4 3-5 3z"/><path fill="#000" opacity=".22" d="M10 7l5-3v9l-9 3v-3l4-3z"/></>;
  else if (item === 'shield') drawing = <><path fill="#a38960" stroke="#b7b9b6" strokeWidth="2" d="M3 2h10v8l-5 5-5-5z"/><path stroke="#655337" d="M6 3v9M10 3v9"/></>;
  else drawing = <><path fill={color} stroke="#30332d" d="M2 4L8 1l6 3v9l-6 3-6-3z"/><path fill="#fff" opacity=".2" d="M2 4l6-3 6 3-6 3z"/><path fill="#000" opacity=".25" d="M8 7l6-3v9l-6 3z"/></>;
  const texture = /torch|redstone|rail|sapling|bed|door|fence|lever|ladder|flower|painting|stairs/.test(item) ? null : blockIcon(item);
  if (texture) drawing = <image href={texture} width="16" height="16" style={{ imageRendering: 'pixelated' }}/>;
  return <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">{drawing}</svg>;
}
