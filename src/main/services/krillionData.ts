/* PLETON daily Minecraft Krillion: prompts, answer bank, scoring and date helpers. */
import type { KrillionRarity } from '../../shared/types'

interface BankAnswer {
  points: number
  aliases: string[]
}

interface BankPrompt {
  id: string
  category: { es: string; en: string }
  prompt: { es: string; en: string }
  answers: BankAnswer[]
}

const answer = (points: number, ...aliases: string[]): BankAnswer => ({ points, aliases })

export const KRILLION_PROMPTS: BankPrompt[] = [
  {
    id: 'hostile-mob',
    category: { es: 'Mob hostil', en: 'Hostile mob' },
    prompt: { es: 'Nombra un mob hostil de Minecraft.', en: 'Name a hostile Minecraft mob.' },
    answers: [
      answer(10, 'zombie', 'zombies', 'zombi', 'zombis'),
      answer(12, 'skeleton', 'skeletons', 'esqueleto', 'esqueletos'),
      answer(15, 'creeper', 'creepers'),
      answer(10, 'spider', 'spiders', 'araña', 'arana', 'arañas', 'aranas'),
      answer(18, 'slime', 'slimes', 'limo', 'limos'),
      answer(20, 'enderman', 'endermen', 'endermans'),
      answer(25, 'witch', 'witches', 'bruja', 'brujas'),
      answer(30, 'blaze', 'blazes'),
      answer(30, 'ghast', 'ghasts'),
      answer(30, 'magma cube', 'magma cubes', 'cubo de magma', 'cubos de magma'),
      answer(35, 'wither skeleton', 'wither skeletons', 'esqueleto wither', 'esqueletos wither', 'esqueleto del wither'),
      answer(35, 'cave spider', 'cave spiders', 'araña de cueva', 'araña de las cuevas', 'arana de cueva'),
      answer(35, 'ender dragon', 'ender dragons', 'dragón del end', 'dragon del end', 'dragón del fin', 'dragon del fin'),
      answer(38, 'drowned', 'drowneds', 'ahogado', 'ahogados'),
      answer(38, 'husk', 'husks', 'cáscara', 'cascara', 'cáscaras', 'cascaras'),
      answer(40, 'stray', 'strays', 'errante', 'errantes'),
      answer(40, 'silverfish', 'silverfishes', 'lepisma', 'lepismas', 'pez de plata'),
      answer(30, 'guardian', 'guardians', 'guardián', 'guardian', 'guardianes'),
      answer(40, 'piglin brute', 'piglin brutes', 'piglin bruto', 'piglins brutos'),
      answer(40, 'pillager', 'pillagers', 'saqueador', 'saqueadores'),
      answer(40, 'ravager', 'ravagers', 'devastador', 'devastadores'),
      answer(45, 'vindicator', 'vindicators', 'vindicador', 'vindicadores'),
      answer(45, 'endermite', 'endermites', 'endermita', 'endermitas'),
      answer(50, 'vex', 'vexes', 'duende', 'duendes'),
      answer(50, 'evoker', 'evokers', 'evocador', 'evocadores', 'invocador'),
      answer(50, 'phantom', 'phantoms', 'fantasma', 'fantasmas'),
      answer(45, 'hoglin', 'hoglins'),
      answer(45, 'zoglin', 'zoglins'),
      answer(55, 'elder guardian', 'elder guardians', 'guardián anciano', 'guardian anciano', 'guardianes ancianos'),
      answer(70, 'breeze', 'breezes', 'brisa', 'brisas'),
      answer(70, 'wither', 'withers'),
      answer(75, 'bogged', 'boggeds', 'empantanado', 'empantanados'),
      answer(75, 'warden', 'wardens', 'guardián del sculk', 'guardian del sculk'),
      answer(80, 'killer bunny', 'killer bunnies', 'conejo asesino', 'conejos asesinos'),
      answer(85, 'illusioner', 'illusioners', 'ilusionista', 'ilusionistas'),
      answer(100, 'creaking', 'creakings', 'crujiente', 'crujientes', 'chirriante', 'chirriantes')
    ]
  },
  {
    id: 'block',
    category: { es: 'Bloque', en: 'Block' },
    prompt: { es: 'Nombra un bloque de Minecraft.', en: 'Name a Minecraft block.' },
    answers: [
      answer(10, 'dirt', 'tierra'),
      answer(10, 'stone', 'stones', 'piedra', 'piedras'),
      answer(12, 'grass block', 'grass blocks', 'bloque de hierba', 'bloques de hierba', 'césped', 'cesped', 'grass'),
      answer(12, 'cobblestone', 'cobblestones', 'adoquín', 'adoquin', 'roca', 'rocas'),
      answer(12, 'sand', 'sands', 'arena', 'arenas'),
      answer(15, 'glass', 'vidrio', 'cristal'),
      answer(15, 'chest', 'chests', 'cofre', 'cofres'),
      answer(18, 'oak planks', 'tablones de roble', 'planks', 'tablones', 'madera de roble'),
      answer(18, 'gravel', 'grava'),
      answer(20, 'crafting table', 'crafting tables', 'mesa de trabajo', 'mesa de crafteo'),
      answer(20, 'furnace', 'furnaces', 'horno', 'hornos'),
      answer(25, 'bedrock', 'roca madre', 'piedra base'),
      answer(25, 'obsidian', 'obsidiana'),
      answer(25, 'deepslate', 'pizarra profunda'),
      answer(30, 'netherrack', 'roca del nether'),
      answer(30, 'glowstone', 'piedra luminosa'),
      answer(30, 'diamond block', 'diamond blocks', 'bloque de diamante', 'bloques de diamante'),
      answer(40, 'hay bale', 'hay bales', 'bala de heno', 'paca de heno'),
      answer(40, 'calcite', 'calcita'),
      answer(45, 'slime block', 'slime blocks', 'bloque de slime', 'bloque de limo'),
      answer(45, 'sculk', 'sculks'),
      answer(45, 'tuff', 'toba'),
      answer(45, 'amethyst block', 'amethyst blocks', 'bloque de amatista', 'bloques de amatista'),
      answer(50, 'mud', 'barro'),
      answer(50, 'moss block', 'moss blocks', 'bloque de musgo', 'bloques de musgo'),
      answer(50, 'note block', 'note blocks', 'bloque de nota', 'bloque musical', 'bloques musicales'),
      answer(50, 'beacon', 'beacons', 'faro', 'faros'),
      answer(55, 'cherry planks', 'tablones de cerezo', 'madera de cerezo'),
      answer(55, 'honey block', 'honey blocks', 'bloque de miel', 'bloques de miel'),
      answer(55, 'jukebox', 'jukeboxes', 'tocadiscos'),
      answer(60, 'spawner', 'spawners', 'monster spawner', 'generador de mobs', 'generador de monstruos'),
      answer(65, 'mangrove roots', 'raíces de mangle', 'raices de mangle'),
      answer(65, 'respawn anchor', 'respawn anchors', 'ancla de reaparición', 'ancla de reaparicion'),
      answer(70, 'lodestone', 'lodestones', 'magnetita', 'piedra imán', 'piedra iman'),
      answer(80, 'trial spawner', 'trial spawners', 'generador de prueba', 'generadores de prueba'),
      answer(85, 'command block', 'command blocks', 'bloque de comandos', 'bloques de comandos'),
      answer(90, 'light block', 'light blocks', 'bloque de luz', 'bloques de luz'),
      answer(95, 'structure block', 'structure blocks', 'bloque de estructura', 'bloques de estructura'),
      answer(100, 'barrier', 'barriers', 'barrera', 'barreras')
    ]
  },
  {
    id: 'enchantment',
    category: { es: 'Encantamiento', en: 'Enchantment' },
    prompt: { es: 'Nombra un encantamiento de Minecraft.', en: 'Name a Minecraft enchantment.' },
    answers: [
      answer(10, 'protection', 'protección', 'proteccion'),
      answer(10, 'sharpness', 'filo'),
      answer(10, 'efficiency', 'eficiencia'),
      answer(15, 'unbreaking', 'irrompibilidad', 'durabilidad'),
      answer(20, 'fortune', 'fortuna'),
      answer(20, 'looting', 'saqueo'),
      answer(20, 'mending', 'reparación', 'reparacion'),
      answer(20, 'power', 'poder'),
      answer(20, 'fire protection', 'protección contra el fuego', 'proteccion contra el fuego'),
      answer(20, 'feather falling', 'caída de pluma', 'caida de pluma'),
      answer(25, 'silk touch', 'toque de seda'),
      answer(25, 'knockback', 'empuje'),
      answer(30, 'infinity', 'infinidad'),
      answer(30, 'smite', 'castigo'),
      answer(30, 'blast protection', 'protección contra explosiones', 'proteccion contra explosiones'),
      answer(30, 'projectile protection', 'protección contra proyectiles', 'proteccion contra proyectiles'),
      answer(30, 'respiration', 'respiración', 'respiracion'),
      answer(35, 'aqua affinity', 'afinidad acuática', 'afinidad acuatica'),
      answer(35, 'fire aspect', 'aspecto ígneo', 'aspecto igneo'),
      answer(35, 'flame', 'llama'),
      answer(40, 'thorns', 'espinas'),
      answer(40, 'sweeping edge', 'filo arrasador'),
      answer(40, 'punch', 'retroceso'),
      answer(40, 'quick charge', 'carga rápida', 'carga rapida'),
      answer(45, 'depth strider', 'agilidad acuática', 'agilidad acuatica'),
      answer(45, 'piercing', 'perforación', 'perforacion'),
      answer(45, 'loyalty', 'lealtad'),
      answer(45, 'impaling', 'empalamiento'),
      answer(50, 'frost walker', 'paso helado'),
      answer(50, 'multishot', 'multidisparo'),
      answer(50, 'riptide', 'propulsión acuática', 'propulsion acuatica'),
      answer(55, 'soul speed', 'velocidad del alma'),
      answer(55, 'bane of arthropods', 'ruina de los artrópodos', 'ruina de los artropodos'),
      answer(55, 'channeling', 'conductividad'),
      answer(60, 'swift sneak', 'paso veloz'),
      answer(70, 'curse of vanishing', 'maldición de desaparición', 'maldicion de desaparicion'),
      answer(70, 'density', 'densidad'),
      answer(75, 'curse of binding', 'maldición de ligamiento', 'maldicion de ligamiento'),
      answer(75, 'breach', 'brecha'),
      answer(100, 'wind burst', 'estallido de viento')
    ]
  },
  {
    id: 'food',
    category: { es: 'Comida', en: 'Food' },
    prompt: { es: 'Nombra una comida de Minecraft.', en: 'Name a Minecraft food.' },
    answers: [
      answer(10, 'apple', 'apples', 'manzana', 'manzanas'),
      answer(12, 'bread', 'pan', 'panes'),
      answer(15, 'carrot', 'carrots', 'zanahoria', 'zanahorias'),
      answer(15, 'potato', 'potatoes', 'patata', 'patatas', 'papa', 'papas'),
      answer(15, 'chicken', 'pollo'),
      answer(20, 'cooked beef', 'steak', 'filete', 'carne asada', 'filete asado'),
      answer(20, 'cooked porkchop', 'chuleta de cerdo cocida', 'chuleta cocida'),
      answer(20, 'raw beef', 'carne cruda', 'filete crudo'),
      answer(20, 'raw porkchop', 'chuleta cruda'),
      answer(25, 'baked potato', 'patata horneada', 'patata asada', 'papa asada'),
      answer(25, 'cooked chicken', 'pollo cocido'),
      answer(25, 'mutton', 'cordero'),
      answer(25, 'cod', 'bacalao'),
      answer(25, 'salmon', 'salmón'),
      answer(25, 'melon slice', 'rodaja de sandía', 'rodaja de sandia', 'slice of melon'),
      answer(30, 'golden apple', 'manzana dorada', 'manzana de oro'),
      answer(30, 'beetroot', 'remolacha'),
      answer(30, 'cookie', 'cookies', 'galleta', 'galletas'),
      answer(30, 'rotten flesh', 'carne podrida'),
      answer(30, 'sweet berries', 'bayas dulces'),
      answer(35, 'pumpkin pie', 'tarta de calabaza', 'pastel de calabaza'),
      answer(35, 'cake', 'tarta', 'pastel'),
      answer(35, 'tropical fish', 'pez tropical'),
      answer(40, 'golden carrot', 'zanahoria dorada'),
      answer(40, 'mushroom stew', 'estofado de setas', 'sopa de setas', 'estofado de hongos'),
      answer(40, 'glow berries', 'bayas luminosas'),
      answer(40, 'kelp', 'alga marina'),
      answer(45, 'honey bottle', 'botella de miel'),
      answer(45, 'pufferfish', 'pez globo'),
      answer(50, 'chorus fruit', 'fruta de coro', 'fruta de chorus'),
      answer(50, 'dried kelp', 'alga marina seca', 'kelp seco'),
      answer(50, 'milk bucket', 'cubo de leche'),
      answer(55, 'rabbit stew', 'estofado de conejo', 'sopa de conejo'),
      answer(55, 'poisonous potato', 'patata venenosa', 'papa venenosa'),
      answer(60, 'spider eye', 'ojo de araña', 'ojo de arana'),
      answer(65, 'suspicious stew', 'estofado sospechoso', 'sopa sospechosa'),
      answer(100, 'enchanted golden apple', 'manzana dorada encantada', 'manzana de oro encantada', 'notch apple', 'manzana de notch')
    ]
  },
  {
    id: 'biome',
    category: { es: 'Bioma', en: 'Biome' },
    prompt: { es: 'Nombra un bioma de Minecraft.', en: 'Name a Minecraft biome.' },
    answers: [
      answer(10, 'plains', 'llanura', 'llanuras'),
      answer(10, 'desert', 'desierto', 'desiertos'),
      answer(10, 'forest', 'bosque', 'bosques'),
      answer(15, 'beach', 'playa', 'playas'),
      answer(15, 'river', 'río', 'rio', 'ríos', 'rios'),
      answer(15, 'ocean', 'océano', 'oceano', 'océanos', 'oceanos'),
      answer(20, 'taiga', 'taigas'),
      answer(20, 'jungle', 'jungla', 'selva'),
      answer(25, 'savanna', 'sabana', 'sabanas'),
      answer(30, 'swamp', 'pantano', 'pantanos'),
      answer(30, 'snowy plains', 'llanura nevada', 'llanuras nevadas'),
      answer(30, 'birch forest', 'bosque de abedules'),
      answer(35, 'nether wastes', 'páramos del nether', 'paramos del nether'),
      answer(40, 'dark forest', 'bosque oscuro'),
      answer(40, 'deep ocean', 'océano profundo', 'oceano profundo'),
      answer(45, 'soul sand valley', 'valle de arena de almas'),
      answer(45, 'crimson forest', 'bosque carmesí', 'bosque carmesi'),
      answer(45, 'warped forest', 'bosque distorsionado'),
      answer(45, 'snowy taiga', 'taiga nevada'),
      answer(45, 'badlands', 'tierras baldías', 'tierras baldias', 'meseta'),
      answer(50, 'lush caves', 'cuevas frondosas'),
      answer(50, 'meadow', 'pradera', 'praderas'),
      answer(50, 'warm ocean', 'océano cálido', 'oceano calido'),
      answer(55, 'flower forest', 'bosque de flores'),
      answer(55, 'ice spikes', 'picos de hielo'),
      answer(55, 'mangrove swamp', 'pantano de mangle'),
      answer(55, 'deep dark', 'oscuridad profunda'),
      answer(55, 'basalt deltas', 'deltas de basalto'),
      answer(55, 'dripstone caves', 'cuevas de dripstone', 'cuevas de estalactitas', 'cuevas de espeleotemas'),
      answer(55, 'frozen ocean', 'océano helado', 'oceano helado'),
      answer(60, 'cherry grove', 'arboleda de cerezo'),
      answer(60, 'stony peaks', 'picos rocosos'),
      answer(65, 'mushroom fields', 'campos de setas', 'isla de setas', 'islas de setas', 'mushroom island'),
      answer(70, 'jagged peaks', 'picos escarpados'),
      answer(70, 'frozen peaks', 'picos helados'),
      answer(70, 'end highlands', 'tierras altas del end'),
      answer(75, 'end midlands', 'tierras medias del end'),
      answer(80, 'end barrens', 'tierras yermas del end'),
      answer(80, 'old growth pine taiga', 'taiga de pinos ancestral', 'taiga de pinos antiguos'),
      answer(100, 'small end islands', 'pequeñas islas del end', 'pequenas islas del end')
    ]
  },
  {
    id: 'tool',
    category: { es: 'Herramienta', en: 'Tool' },
    prompt: { es: 'Nombra una herramienta de Minecraft.', en: 'Name a Minecraft tool.' },
    answers: [
      answer(10, 'pickaxe', 'pickaxes', 'pico', 'picos'),
      answer(10, 'sword', 'swords', 'espada', 'espadas'),
      answer(12, 'axe', 'axes', 'hacha', 'hachas'),
      answer(12, 'shovel', 'shovels', 'pala', 'palas'),
      answer(18, 'hoe', 'hoes', 'azada', 'azadas'),
      answer(15, 'bow', 'bows', 'arco', 'arcos'),
      answer(20, 'bucket', 'buckets', 'cubo', 'cubos'),
      answer(25, 'shears', 'tijeras'),
      answer(25, 'crossbow', 'crossbows', 'ballesta', 'ballestas'),
      answer(25, 'water bucket', 'cubo de agua'),
      answer(30, 'fishing rod', 'caña de pescar', 'cana de pescar'),
      answer(30, 'shield', 'shields', 'escudo', 'escudos'),
      answer(30, 'lava bucket', 'cubo de lava'),
      answer(35, 'flint and steel', 'mechero', 'pedernal y acero'),
      answer(35, 'trident', 'tridents', 'tridente', 'tridentes'),
      answer(35, 'saddle', 'saddles', 'silla de montar', 'sillas de montar'),
      answer(35, 'compass', 'compasses', 'brújula', 'brujula'),
      answer(40, 'clock', 'clocks', 'reloj', 'relojes'),
      answer(40, 'lead', 'leads', 'lazo', 'correa'),
      answer(45, 'name tag', 'name tags', 'etiqueta', 'etiqueta de nombre'),
      answer(45, 'elytra', 'elytras', 'élitros', 'elitros'),
      answer(55, 'spyglass', 'spyglasses', 'catalejo'),
      answer(60, 'mace', 'maces', 'maza', 'mazas'),
      answer(60, 'totem of undying', 'tótem de la inmortalidad', 'totem de la inmortalidad'),
      answer(65, 'carrot on a stick', 'caña con zanahoria', 'cana con zanahoria', 'zanahoria en un palo'),
      answer(70, 'brush', 'brushes', 'pincel', 'pinceles'),
      answer(80, 'bucket of axolotl', 'cubo de ajolote', 'cubo con ajolote'),
      answer(85, 'recovery compass', 'brújula de recuperación', 'brujula de recuperacion'),
      answer(100, 'warped fungus on a stick', 'hongo distorsionado en un palo', 'hongo deformado en un palo')
    ]
  },
  {
    id: 'mineral',
    category: { es: 'Mineral', en: 'Mineral' },
    prompt: { es: 'Nombra un mineral de Minecraft.', en: 'Name a Minecraft mineral.' },
    answers: [
      answer(10, 'coal', 'carbón', 'carbon'),
      answer(10, 'iron', 'hierro'),
      answer(10, 'diamond', 'diamonds', 'diamante', 'diamantes'),
      answer(15, 'gold', 'oro'),
      answer(20, 'copper', 'cobre'),
      answer(20, 'redstone', 'piedra roja'),
      answer(25, 'emerald', 'emeralds', 'esmeralda', 'esmeraldas'),
      answer(30, 'lapis lazuli', 'lapislázuli', 'lapislazuli', 'lapis'),
      answer(30, 'quartz', 'cuarzo'),
      answer(35, 'amethyst', 'amatista'),
      answer(35, 'diamond ore', 'mena de diamante', 'mineral de diamante'),
      answer(40, 'netherite', 'netherita'),
      answer(40, 'iron ore', 'mena de hierro', 'mineral de hierro'),
      answer(40, 'gold ore', 'mena de oro', 'mineral de oro'),
      answer(40, 'coal ore', 'mena de carbón', 'mena de carbon', 'mineral de carbón', 'mineral de carbon'),
      answer(45, 'redstone ore', 'mena de redstone', 'mineral de redstone'),
      answer(45, 'copper ore', 'mena de cobre', 'mineral de cobre'),
      answer(45, 'charcoal', 'carbón vegetal', 'carbon vegetal'),
      answer(45, 'netherite ingot', 'lingote de netherita'),
      answer(50, 'emerald ore', 'mena de esmeralda', 'mineral de esmeralda'),
      answer(50, 'raw iron', 'hierro en bruto', 'hierro crudo'),
      answer(50, 'flint', 'pedernal'),
      answer(50, 'gold nugget', 'pepita de oro'),
      answer(50, 'iron nugget', 'pepita de hierro'),
      answer(55, 'lapis ore', 'mena de lapislázuli', 'mena de lapislazuli', 'mineral de lapislázuli'),
      answer(55, 'raw gold', 'oro en bruto', 'oro crudo'),
      answer(55, 'raw copper', 'cobre en bruto', 'cobre crudo'),
      answer(60, 'amethyst cluster', 'racimo de amatista'),
      answer(60, 'nether quartz ore', 'mena de cuarzo del nether', 'mena de cuarzo'),
      answer(65, 'nether gold ore', 'mena de oro del nether'),
      answer(70, 'netherite scrap', 'chatarra de netherita'),
      answer(90, 'deepslate diamond ore', 'mena de diamante de pizarra profunda', 'mena de diamante en pizarra profunda'),
      answer(100, 'ancient debris', 'escombros antiguos')
    ]
  },
  {
    id: 'structure',
    category: { es: 'Estructura', en: 'Structure' },
    prompt: { es: 'Nombra una estructura de Minecraft.', en: 'Name a Minecraft structure.' },
    answers: [
      answer(10, 'village', 'villages', 'aldea', 'aldeas', 'pueblo'),
      answer(25, 'stronghold', 'strongholds', 'fortaleza', 'fortalezas'),
      answer(25, 'nether fortress', 'nether fortresses', 'fortaleza del nether'),
      answer(30, 'desert temple', 'desert temples', 'templo del desierto'),
      answer(30, 'mineshaft', 'mineshafts', 'mina abandonada', 'mina'),
      answer(30, 'shipwreck', 'shipwrecks', 'naufragio', 'barco hundido'),
      answer(35, 'end city', 'end cities', 'ciudad del end'),
      answer(35, 'igloo', 'igloos', 'iglú', 'iglu'),
      answer(35, 'ocean monument', 'ocean monuments', 'monumento oceánico', 'monumento oceanico'),
      answer(40, 'pillager outpost', 'pillager outposts', 'puesto de saqueadores', 'torre de saqueadores', 'avanzada de saqueadores'),
      answer(40, 'jungle temple', 'jungle temples', 'templo de la jungla'),
      answer(40, 'ruined portal', 'ruined portals', 'portal en ruinas'),
      answer(40, 'bastion remnant', 'bastion remnants', 'bastión en ruinas', 'bastion en ruinas', 'bastión', 'bastion'),
      answer(45, 'woodland mansion', 'woodland mansions', 'mansión del bosque', 'mansion del bosque'),
      answer(45, 'witch hut', 'witch huts', 'cabaña de bruja', 'cabana de bruja'),
      answer(45, 'buried treasure', 'tesoro enterrado'),
      answer(50, 'ocean ruins', 'ruinas oceánicas', 'ruinas oceanicas'),
      answer(55, 'dungeon', 'dungeons', 'mazmorra', 'mazmorras'),
      answer(55, 'ancient city', 'ancient cities', 'ciudad antigua'),
      answer(60, 'amethyst geode', 'amethyst geodes', 'geoda de amatista'),
      answer(60, 'desert well', 'desert wells', 'pozo del desierto'),
      answer(65, 'fossil', 'fossils', 'fósil', 'fosil'),
      answer(65, 'trial chambers', 'cámaras de prueba', 'camaras de prueba'),
      answer(70, 'trail ruins', 'ruinas del sendero'),
      answer(75, 'end gateway', 'end gateways', 'puerta del end'),
      answer(85, 'stronghold library', 'biblioteca de la fortaleza'),
      answer(90, 'end ship', 'end ships', 'nave del end', 'barco del end'),
      answer(100, 'bastion treasure room', 'sala del tesoro del bastión', 'sala del tesoro del bastion')
    ]
  },
  {
    id: 'passive-mob',
    category: { es: 'Mob pasivo', en: 'Passive mob' },
    prompt: { es: 'Nombra un mob pasivo de Minecraft.', en: 'Name a passive Minecraft mob.' },
    answers: [
      answer(10, 'cow', 'cows', 'vaca', 'vacas'),
      answer(10, 'pig', 'pigs', 'cerdo', 'cerdos', 'chancho'),
      answer(10, 'sheep', 'oveja', 'ovejas'),
      answer(10, 'chicken', 'chickens', 'gallina', 'gallinas', 'pollo'),
      answer(15, 'horse', 'horses', 'caballo', 'caballos'),
      answer(20, 'wolf', 'wolves', 'lobo', 'lobos'),
      answer(20, 'cat', 'cats', 'gato', 'gatos'),
      answer(20, 'villager', 'villagers', 'aldeano', 'aldeanos'),
      answer(25, 'donkey', 'donkeys', 'burro', 'burros'),
      answer(25, 'llama', 'llamas'),
      answer(25, 'rabbit', 'rabbits', 'conejo', 'conejos'),
      answer(30, 'bee', 'bees', 'abeja', 'abejas'),
      answer(30, 'fox', 'foxes', 'zorro', 'zorros'),
      answer(30, 'squid', 'squids', 'calamar', 'calamares'),
      answer(35, 'parrot', 'parrots', 'loro', 'loros'),
      answer(35, 'turtle', 'turtles', 'tortuga', 'tortugas'),
      answer(35, 'goat', 'goats', 'cabra', 'cabras'),
      answer(35, 'cod', 'bacalao'),
      answer(35, 'salmon', 'salmón'),
      answer(35, 'mule', 'mules', 'mula', 'mulas'),
      answer(40, 'panda', 'pandas'),
      answer(40, 'iron golem', 'iron golems', 'gólem de hierro', 'golem de hierro'),
      answer(45, 'polar bear', 'polar bears', 'oso polar', 'osos polares'),
      answer(45, 'frog', 'frogs', 'rana', 'ranas'),
      answer(45, 'bat', 'bats', 'murciélago', 'murcielago'),
      answer(45, 'dolphin', 'dolphins', 'delfín', 'delfin'),
      answer(45, 'tropical fish', 'pez tropical'),
      answer(45, 'camel', 'camels', 'camello', 'camellos'),
      answer(45, 'wandering trader', 'wandering traders', 'comerciante ambulante'),
      answer(45, 'ocelot', 'ocelots', 'ocelote', 'ocelotes'),
      answer(50, 'axolotl', 'axolotls', 'ajolote', 'ajolotes'),
      answer(50, 'glow squid', 'glow squids', 'calamar luminoso'),
      answer(50, 'pufferfish', 'pez globo'),
      answer(55, 'snow golem', 'snow golems', 'gólem de nieve', 'golem de nieve', 'muñeco de nieve', 'muneco de nieve'),
      answer(55, 'strider', 'striders', 'caminante'),
      answer(60, 'mooshroom', 'mooshrooms', 'vaca seta', 'vaca de setas'),
      answer(60, 'armadillo', 'armadillos'),
      answer(65, 'allay', 'allays'),
      answer(70, 'tadpole', 'tadpoles', 'renacuajo', 'renacuajos'),
      answer(70, 'sniffer', 'sniffers', 'olfateador', 'olfateadores'),
      answer(95, 'ghastling', 'ghastlings', 'ghast pequeño', 'ghast pequeno', 'cría de ghast', 'cria de ghast'),
      answer(100, 'happy ghast', 'happy ghasts', 'ghast feliz')
    ]
  },
  {
    id: 'light-block',
    category: { es: 'Bloque luminoso', en: 'Light block' },
    prompt: { es: 'Nombra un bloque que emita luz.', en: 'Name a block that emits light.' },
    answers: [
      answer(10, 'torch', 'torches', 'antorcha', 'antorchas'),
      answer(15, 'lava'),
      answer(20, 'fire', 'fuego'),
      answer(20, 'lantern', 'lanterns', 'farol', 'faroles', 'linterna', 'linternas'),
      answer(30, 'glowstone', 'piedra luminosa'),
      answer(30, 'campfire', 'campfires', 'fogata', 'fogatas'),
      answer(35, 'sea lantern', 'sea lanterns', 'farol marino', 'linterna marina'),
      answer(35, 'magma block', 'magma blocks', 'bloque de magma'),
      answer(35, 'jack o lantern', 'jack-o-lantern', 'calabaza iluminada', 'calabaza de halloween'),
      answer(35, 'soul lantern', 'soul lanterns', 'farol de almas', 'linterna de almas'),
      answer(40, 'beacon', 'beacons', 'faro', 'faros'),
      answer(45, 'redstone lamp', 'redstone lamps', 'lámpara de redstone', 'lampara de redstone'),
      answer(45, 'shroomlight', 'shroomlights', 'luz de seta', 'hongo luminoso'),
      answer(50, 'end rod', 'end rods', 'vara del end', 'barra del end'),
      answer(50, 'sea pickle', 'sea pickles', 'pepino de mar'),
      answer(50, 'soul fire', 'fuego de almas'),
      answer(55, 'candle', 'candles', 'vela', 'velas'),
      answer(55, 'crying obsidian', 'obsidiana llorona'),
      answer(55, 'glow berries', 'bayas luminosas'),
      answer(60, 'amethyst cluster', 'amethyst clusters', 'racimo de amatista'),
      answer(60, 'froglight', 'froglights', 'luz de rana'),
      answer(60, 'respawn anchor', 'respawn anchors', 'ancla de reaparición', 'ancla de reaparicion'),
      answer(65, 'glow lichen', 'liquen luminoso'),
      answer(65, 'enchanting table', 'enchanting tables', 'mesa de encantamientos'),
      answer(70, 'ochre froglight', 'luz de rana ocre'),
      answer(70, 'verdant froglight', 'luz de rana verde'),
      answer(70, 'pearlescent froglight', 'luz de rana nacarada'),
      answer(70, 'conduit', 'conduits', 'conducto'),
      answer(90, 'copper bulb', 'copper bulbs', 'bombilla de cobre', 'lámpara de cobre', 'lampara de cobre'),
      answer(100, 'firefly bush', 'firefly bushes', 'arbusto de luciérnagas', 'arbusto de luciernagas')
    ]
  },
  {
    id: 'crop',
    category: { es: 'Cultivo', en: 'Crop' },
    prompt: { es: 'Nombra un cultivo de Minecraft.', en: 'Name a Minecraft crop.' },
    answers: [
      answer(10, 'wheat', 'trigo'),
      answer(15, 'carrots', 'carrot', 'zanahoria', 'zanahorias'),
      answer(15, 'potatoes', 'potato', 'patata', 'patatas', 'papa', 'papas'),
      answer(20, 'pumpkin', 'pumpkins', 'calabaza', 'calabazas'),
      answer(20, 'melon', 'melons', 'melón', 'sandía', 'sandia'),
      answer(25, 'beetroot', 'beetroots', 'remolacha', 'remolachas'),
      answer(25, 'sugarcane', 'sugar cane', 'caña de azúcar', 'cana de azucar'),
      answer(25, 'mushroom', 'mushrooms', 'seta', 'setas', 'hongo', 'hongos', 'champiñón', 'champinon'),
      answer(30, 'cactus', 'cactuses'),
      answer(30, 'kelp', 'alga marina'),
      answer(30, 'wheat seeds', 'semillas de trigo'),
      answer(35, 'cocoa beans', 'cacao', 'granos de cacao'),
      answer(35, 'sweet berries', 'bayas dulces'),
      answer(35, 'bamboo', 'bambú', 'bambu'),
      answer(40, 'nether wart', 'verruga del nether', 'verruga del infierno'),
      answer(40, 'glow berries', 'bayas luminosas'),
      answer(45, 'beetroot seeds', 'semillas de remolacha'),
      answer(45, 'melon seeds', 'semillas de sandía', 'semillas de sandia'),
      answer(45, 'pumpkin seeds', 'semillas de calabaza'),
      answer(55, 'chorus fruit', 'fruta de coro', 'fruta de chorus'),
      answer(60, 'sea pickle', 'sea pickles', 'pepino de mar'),
      answer(85, 'chorus flower', 'flor de coro', 'flor de chorus'),
      answer(95, 'pitcher plant', 'pitcher plants', 'planta jarra', 'planta de jarra'),
      answer(100, 'torchflower', 'torchflowers', 'flor antorcha', 'antorcha floral')
    ]
  },
  {
    id: 'wood',
    category: { es: 'Tipo de madera', en: 'Wood type' },
    prompt: { es: 'Nombra un tipo de madera de Minecraft.', en: 'Name a Minecraft wood type.' },
    answers: [
      answer(10, 'oak', 'roble', 'oak planks', 'tablones de roble'),
      answer(20, 'spruce', 'abeto', 'picea', 'spruce planks', 'tablones de abeto'),
      answer(20, 'birch', 'abedul', 'birch planks', 'tablones de abedul'),
      answer(25, 'jungle', 'jungla', 'jungle planks', 'tablones de jungla'),
      answer(30, 'acacia', 'acacia planks', 'tablones de acacia'),
      answer(30, 'dark oak', 'roble oscuro', 'dark oak planks', 'tablones de roble oscuro'),
      answer(35, 'cherry', 'cerezo', 'cherry planks', 'tablones de cerezo'),
      answer(40, 'bamboo', 'bambú', 'bambu', 'bamboo planks', 'tablones de bambú', 'tablones de bambu'),
      answer(45, 'crimson', 'carmesí', 'carmesi', 'crimson planks', 'tablones carmesí', 'tablones carmesi'),
      answer(45, 'warped', 'distorsionado', 'warped planks', 'tablones distorsionados'),
      answer(45, 'mangrove', 'mangle', 'mangrove planks', 'tablones de mangle'),
      answer(50, 'bamboo block', 'bamboo blocks', 'bloque de bambú', 'bloque de bambu'),
      answer(55, 'crimson stem', 'crimson stems', 'tallo carmesí', 'tallo carmesi'),
      answer(55, 'warped stem', 'warped stems', 'tallo distorsionado'),
      answer(55, 'stripped oak', 'roble pelado'),
      answer(60, 'stripped spruce', 'abeto pelado'),
      answer(60, 'stripped birch', 'abedul pelado'),
      answer(65, 'stripped jungle', 'jungla pelada'),
      answer(65, 'stripped acacia', 'acacia pelada'),
      answer(75, 'crimson hyphae', 'hifas carmesí', 'hifas carmesi'),
      answer(75, 'warped hyphae', 'hifas distorsionadas'),
      answer(75, 'stripped dark oak', 'roble oscuro pelado'),
      answer(80, 'stripped cherry', 'cerezo pelado'),
      answer(80, 'stripped mangrove', 'mangle pelado'),
      answer(85, 'bamboo mosaic', 'bamboo mosaics', 'mosaico de bambú', 'mosaico de bambu'),
      answer(90, 'stripped bamboo', 'bambú pelado', 'bambu pelado'),
      answer(100, 'pale oak', 'roble pálido', 'roble palido', 'pale oak planks', 'tablones de roble pálido', 'tablones de roble palido', 'stripped pale oak', 'roble pálido pelado', 'roble palido pelado')
    ]
  },
  {
    id: 'nether-mob',
    category: { es: 'Mob del Nether', en: 'Nether mob' },
    prompt: { es: 'Nombra un mob del Nether.', en: 'Name a Nether mob.' },
    answers: [
      answer(20, 'zombified piglin', 'zombified piglins', 'zombie pigman', 'zombie pigmen', 'piglin zombificado', 'cerdo zombie', 'piglin zombie'),
      answer(25, 'piglin', 'piglins'),
      answer(30, 'ghast', 'ghasts'),
      answer(25, 'blaze', 'blazes'),
      answer(30, 'magma cube', 'magma cubes', 'cubo de magma'),
      answer(35, 'wither skeleton', 'wither skeletons', 'esqueleto wither', 'esqueleto del wither'),
      answer(45, 'piglin brute', 'piglin brutes', 'piglin bruto'),
      answer(50, 'hoglin', 'hoglins'),
      answer(50, 'strider', 'striders', 'caminante'),
      answer(55, 'zoglin', 'zoglins'),
      answer(70, 'enderman', 'endermen'),
      answer(80, 'wither', 'withers'),
      answer(85, 'happy ghast', 'happy ghasts', 'ghast feliz'),
      answer(100, 'ghastling', 'ghastlings', 'ghast pequeño', 'ghast pequeno', 'cría de ghast', 'cria de ghast')
    ]
  },
  {
    id: 'status-effect',
    category: { es: 'Efecto de estado', en: 'Status effect' },
    prompt: { es: 'Nombra un efecto de estado de Minecraft.', en: 'Name a Minecraft status effect.' },
    answers: [
      answer(15, 'speed', 'velocidad'),
      answer(20, 'regeneration', 'regeneración', 'regeneracion'),
      answer(25, 'strength', 'fuerza'),
      answer(25, 'slowness', 'lentitud'),
      answer(30, 'poison', 'veneno'),
      answer(30, 'fire resistance', 'resistencia al fuego'),
      answer(30, 'water breathing', 'respiración acuática', 'respiracion acuatica'),
      answer(30, 'night vision', 'visión nocturna', 'vision nocturna'),
      answer(30, 'haste', 'prisa', 'prisa minera'),
      answer(35, 'jump boost', 'salto', 'impulso de salto'),
      answer(35, 'resistance', 'resistencia'),
      answer(35, 'invisibility', 'invisibilidad'),
      answer(35, 'nausea', 'náusea', 'nausea'),
      answer(35, 'hunger', 'hambre'),
      answer(40, 'absorption', 'absorción', 'absorcion'),
      answer(40, 'weakness', 'debilidad'),
      answer(40, 'slow falling', 'caída lenta', 'caida lenta'),
      answer(40, 'instant health', 'salud instantánea', 'salud instantanea'),
      answer(40, 'mining fatigue', 'fatiga minera'),
      answer(45, 'instant damage', 'daño instantáneo', 'dano instantaneo'),
      answer(45, 'blindness', 'ceguera'),
      answer(45, 'health boost', 'aumento de salud'),
      answer(50, 'glowing', 'brillo'),
      answer(50, 'levitation', 'levitación', 'levitacion'),
      answer(55, 'wither', 'marchitez'),
      answer(55, 'bad omen', 'mal presagio'),
      answer(55, 'conduit power', 'poder del conducto'),
      answer(55, 'dolphins grace', 'gracia del delfín', 'gracia del delfin'),
      answer(60, 'saturation', 'saturación', 'saturacion'),
      answer(60, 'darkness', 'oscuridad'),
      answer(60, 'hero of the village', 'héroe de la aldea', 'heroe de la aldea'),
      answer(65, 'luck', 'suerte'),
      answer(70, 'unluck', 'mala suerte'),
      answer(80, 'raid omen', 'presagio de incursión', 'presagio de incursion'),
      answer(90, 'wind charged', 'cargado de viento'),
      answer(90, 'weaving', 'tejido'),
      answer(90, 'oozing', 'supuración', 'supuracion', 'chorreo'),
      answer(90, 'infested', 'infestado'),
      answer(100, 'trial omen', 'presagio de prueba')
    ]
  }
]

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function previousDateKey(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  return localDateKey(new Date(year, (month ?? 1) - 1, (day ?? 1) - 1))
}

export function nextLocalMidnight(date = new Date()): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).getTime()
}

function hashString(input: string): number {
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) | 0
    let t = Math.imul(value ^ (value >>> 15), 1 | value)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function selectPromptIds(dateKey: string, count = 7): string[] {
  const random = mulberry32(hashString(`pleton-krillion:${dateKey}`))
  const pool = KRILLION_PROMPTS.map((prompt) => prompt.id)
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = pool[index]
    pool[index] = pool[swap]
    pool[swap] = current
  }
  return pool.slice(0, Math.min(count, pool.length))
}

export function findBankPrompt(id: string): BankPrompt | undefined {
  return KRILLION_PROMPTS.find((prompt) => prompt.id === id)
}

export function promptMaxPoints(prompt: BankPrompt): number {
  return Math.max(...prompt.answers.map((entry) => entry.points))
}

function normalize(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(the|a|an|el|la|los|las|un|una|unos|unas)\s+/, '')
    .trim()
}

function formsOf(input: string): string[] {
  const base = normalize(input)
  const forms = new Set<string>([base])
  if (base.endsWith('ies') && base.length > 4) forms.add(`${base.slice(0, -3)}y`)
  if (base.endsWith('es') && base.length > 4) forms.add(base.slice(0, -2))
  if (base.endsWith('s') && base.length > 3) forms.add(base.slice(0, -1))
  return Array.from(forms).filter(Boolean)
}

interface IndexedAnswer {
  points: number
  aliases: string[]
}

const answerIndexes = new Map<string, IndexedAnswer[]>()
for (const prompt of KRILLION_PROMPTS) {
  answerIndexes.set(prompt.id, prompt.answers.map((entry) => ({
    points: entry.points,
    aliases: entry.aliases.map(normalize).filter(Boolean)
  })))
}

export interface KrillionMatch {
  points: number
  rarity: KrillionRarity
}

export function matchKrillionAnswer(promptId: string, input: string): KrillionMatch | null {
  const entries = answerIndexes.get(promptId)
  if (!entries) return null
  const forms = formsOf(input)
  if (forms.length === 0) return null

  for (const form of forms) {
    let exact: IndexedAnswer | null = null
    for (const entry of entries) {
      if (entry.aliases.includes(form) && (!exact || entry.points > exact.points)) exact = entry
    }
    if (exact) return { points: exact.points, rarity: rarityForPoints(exact.points) }
  }

  // Friendly fallback: accept a known name inside a longer answer, e.g.
  // "pico de diamante" or "zombie del desierto". Prefer the longest name.
  let best: { points: number; length: number } | null = null
  for (const form of forms) {
    const padded = ` ${form} `
    for (const entry of entries) {
      for (const alias of entry.aliases) {
        if (alias.length < 3) continue
        if (!padded.includes(` ${alias} `)) continue
        if (!best || alias.length > best.length || (alias.length === best.length && entry.points > best.points)) {
          best = { points: entry.points, length: alias.length }
        }
      }
    }
  }
  return best ? { points: best.points, rarity: rarityForPoints(best.points) } : null
}

export function rarityForPoints(points: number): KrillionRarity {
  if (points >= 90) return 'krillion'
  if (points >= 70) return 'deepCut'
  if (points >= 40) return 'rare'
  if (points >= 20) return 'uncommon'
  return 'common'
}
