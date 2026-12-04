/**
 * PFD Tools: a draw.io plugin for process flow diagrams in materials processing.
 *
 * Adds three tools under PFD Tools: in the menubar and under Extras, or in the "..." menu of draw.io's
 * newer layout:
 *   1. Add equipment: palette of metallurgical symbols with auto-generated tags (F-203).
 *   2. Add stream: connects two units with a numbered stream carrying flow/temperature data.
 *   3. Connect tables: links stream numbers to rows in an .xlsx or .csv file and fills the
 *      labels from it. A second sheet (or file) can supply each unit's energy terms by tag:
 *      power W, reaction heat R and heat duty Q. Generate workbook writes an .xlsx with a row
 *      per stream and unit, ready to fill in, and links the page to it.
 *
 * Everything the plugin knows is stored in the diagram itself (cell attributes and the
 * page root), and every label is real text, so diagrams still read correctly in a copy
 * of draw.io without the plugin.
 */
Draw.loadPlugin(function(ui)
{
	'use strict';

	var PFD_VERSION = '0.16.8';

	// Two copies installed (e.g. an unpacked one and the store one): run only the first. The
	// extension build puts a placeholder with starting: true here while this copy waits to run.
	if (window.PFDTools != null && !window.PFDTools.starting)
	{
		var running = String(window.PFDTools.version), parts = function(v) { return v.split('.').map(Number); };
		var a = parts(running), b = parts(PFD_VERSION), cmp = 0;

		for (var vi = 0; vi < 3 && cmp == 0; vi++) cmp = (a[vi] || 0) - (b[vi] || 0);

		setTimeout(function()
		{
			ui.alert('Two copies of PFD Tools are installed' + (cmp != 0 ? ': ' + running + ' and ' + PFD_VERSION + '. Remove ' +
				(cmp < 0 ? running : PFD_VERSION) : '. Remove one of them') + ' from your browser’s extensions page, then reload this page.');
		}, 1500);

		return;
	}

	var graph = ui.editor.graph;
	var model = graph.model;

	// ---------------------------------------------------------------------------------
	// Equipment library
	// ---------------------------------------------------------------------------------

	// Plant areas give a tag its first digit (F-203 is in area 200). Every process divides its plant
	// differently, so the areas aren't named, and every new unit starts in area 100 until the
	// student sets its area.
	var AREAS = [100, 200, 300, 400, 500, 600, 700, 800, 900].map(function(n) { return {n: n, label: 'Area ' + n}; });
	var DEFAULT_AREA = 100;

	var TYPES = {
		shredder: {label: 'Shredder', prefix: 'SH', group: 'Scrap preparation', w: 96, h: 72, course: true},
		magsep: {label: 'Magnetic separator', prefix: 'MS', group: 'Scrap preparation', w: 96, h: 72, course: true},
		eddy: {label: 'Eddy current separator', prefix: 'EC', group: 'Scrap preparation', w: 96, h: 72, course: true},
		kiln: {label: 'Delacquering kiln', prefix: 'K', group: 'Scrap preparation', w: 112, h: 64, course: true},
		rotary: {label: 'Rotary furnace', prefix: 'F', group: 'Melting & treatment', w: 120, h: 76, course: true},
		reverb: {label: 'Reverberatory furnace', prefix: 'F', group: 'Melting & treatment', w: 124, h: 84, course: true},
		induction: {label: 'Induction furnace', prefix: 'F', group: 'Melting & treatment', w: 84, h: 84, course: true},
		holding: {label: 'Holding furnace', prefix: 'F', group: 'Melting & treatment', w: 100, h: 72, course: true},
		degasser: {label: 'Rotary degasser', prefix: 'DG', group: 'Melting & treatment', w: 96, h: 76, course: true},
		filter: {label: 'Ceramic foam filter', prefix: 'FL', group: 'Melting & treatment', w: 80, h: 64, course: true},
		ladle: {label: 'Transfer ladle', prefix: 'L', group: 'Casting', w: 80, h: 76, course: true},
		dccaster: {label: 'DC caster', prefix: 'CS', group: 'Casting', w: 96, h: 84, course: true},
		yard: {label: 'Product storage (ingot yard)', prefix: 'YD', group: 'Casting', w: 100, h: 64, course: true},
		// Casting (added 0.14.0): loosely after textbook and patent schematics of foundry equipment
		sandMould: {label: 'Sand mould (cope and drag)', prefix: 'MD', group: 'Casting', w: 96, h: 80, course: true},
		muller: {label: 'Sand muller / mixer', prefix: 'MU', group: 'Casting', w: 92, h: 76, course: true},
		shakeout: {label: 'Shakeout grate', prefix: 'SO', group: 'Casting', w: 104, h: 76, course: true},
		hpdc: {label: 'High-pressure die casting machine', prefix: 'DCM', group: 'Casting', w: 124, h: 72, course: true},
		gravityDie: {label: 'Permanent mould (gravity / tilt)', prefix: 'PM', group: 'Casting', w: 96, h: 84, course: true},
		centrifugal: {label: 'Centrifugal casting machine', prefix: 'CM', group: 'Casting', w: 120, h: 72, course: true},
		strandCaster: {label: 'Continuous caster (curved strand)', prefix: 'CC', group: 'Casting', w: 116, h: 104, course: true},
		// Heat treatment (added 0.14.1): loosely after vendor and patent schematics of heat-treating lines
		integralQuench: {label: 'Integral-quench batch furnace', prefix: 'HT', group: 'Heat treatment', w: 124, h: 88, course: true},
		quenchTank: {label: 'Quench tank (agitated)', prefix: 'QT', group: 'Heat treatment', w: 84, h: 84, course: true},
		vacuumFurnace: {label: 'Vacuum furnace (gas quench)', prefix: 'VF', group: 'Heat treatment', w: 124, h: 76, course: true},
		meshBelt: {label: 'Mesh-belt continuous furnace', prefix: 'BF', group: 'Heat treatment', w: 140, h: 64, course: true},
		ageingOven: {label: 'Ageing / tempering oven', prefix: 'OV', group: 'Heat treatment', w: 90, h: 80, course: true},
		saltBath: {label: 'Salt bath furnace', prefix: 'SBF', group: 'Heat treatment', w: 80, h: 86, course: true},
		inductionHardener: {label: 'Induction hardening station', prefix: 'IH', group: 'Heat treatment', w: 76, h: 100, course: true},
		// Polymers and composites (added 0.14.2): loosely after patent drawings and process schematics
		injectionMoulding: {label: 'Injection moulding machine', prefix: 'IM', group: 'Polymers & composites', w: 144, h: 72, course: true},
		extruder: {label: 'Single-screw extruder', prefix: 'EX', group: 'Polymers & composites', w: 140, h: 64, course: true},
		blowMoulding: {label: 'Extrusion blow moulding', prefix: 'BM', group: 'Polymers & composites', w: 100, h: 100, course: true},
		compressionPress: {label: 'Compression moulding press', prefix: 'CP', group: 'Polymers & composites', w: 92, h: 104, course: true},
		thermoformer: {label: 'Thermoformer (vacuum)', prefix: 'TF', group: 'Polymers & composites', w: 96, h: 92, course: true},
		autoclave: {label: 'Composite cure autoclave', prefix: 'AU', group: 'Polymers & composites', w: 132, h: 76, course: true},
		granulator: {label: 'Granulator (regrind)', prefix: 'GR', group: 'Polymers & composites', w: 80, h: 100, course: true},
		// Powders and atomisation (added 0.14.3): loosely after atomisation reviews, course notes and nozzle patents
		gasAtomiser: {label: 'Gas atomiser (close-coupled)', prefix: 'GA', group: 'Powders & atomisation', w: 92, h: 124, course: true},
		waterAtomiser: {label: 'Water atomiser', prefix: 'WA', group: 'Powders & atomisation', w: 92, h: 112, course: true},
		prepAtomiser: {label: 'Plasma rotating electrode (PREP)', prefix: 'RE', group: 'Powders & atomisation', w: 124, h: 84, course: true},
		discAtomiser: {label: 'Centrifugal (spinning disc) atomiser', prefix: 'RD', group: 'Powders & atomisation', w: 92, h: 104, course: true},
		vBlender: {label: 'V-blender (powder mixing)', prefix: 'VB', group: 'Powders & atomisation', w: 104, h: 92, course: true},
		sieveShaker: {label: 'Sieve stack / powder classifier', prefix: 'PS', group: 'Powders & atomisation', w: 76, h: 100, course: true},
		// Additive manufacturing (added 0.14.4): one per main ISO/ASTM 52900 process category, plus post-processing
		pbfPrinter: {label: 'Laser powder bed fusion printer', prefix: 'AM', group: 'Additive manufacturing', w: 120, h: 108, course: true},
		dedHead: {label: 'Directed energy deposition (powder)', prefix: 'DED', group: 'Additive manufacturing', w: 96, h: 104, course: true},
		waam: {label: 'Wire-arc AM cell (WAAM)', prefix: 'WM', group: 'Additive manufacturing', w: 112, h: 92, course: true},
		binderJet: {label: 'Binder jetting printer', prefix: 'BJ', group: 'Additive manufacturing', w: 120, h: 96, course: true},
		fdmPrinter: {label: 'Material extrusion printer (FFF/FDM)', prefix: 'FDM', group: 'Additive manufacturing', w: 96, h: 104, course: true},
		vatPrinter: {label: 'Vat photopolymerisation printer', prefix: 'SLA', group: 'Additive manufacturing', w: 92, h: 100, course: true},
		depowdering: {label: 'Depowdering station (inert glovebox)', prefix: 'DP', group: 'Additive manufacturing', w: 100, h: 92, course: true},
		// Powder consolidation and sintering (added 0.14.5): loosely after powder-metallurgy lecture schematics and patents
		compactionPress: {label: 'Uniaxial compaction press (die and punches)', prefix: 'CMP', group: 'Powder consolidation', w: 84, h: 104, course: true},
		cip: {label: 'Cold isostatic press (CIP)', prefix: 'CIP', group: 'Powder consolidation', w: 92, h: 104, course: true},
		hip: {label: 'Hot isostatic press (HIP)', prefix: 'HIP', group: 'Powder consolidation', w: 100, h: 108, course: true},
		sps: {label: 'Spark plasma sintering (SPS / FAST)', prefix: 'SPS', group: 'Powder consolidation', w: 112, h: 112, course: true},
		debinding: {label: 'Solvent debinding tank', prefix: 'DB', group: 'Powder consolidation', w: 92, h: 96, course: true},
		sinterFurnace: {label: 'Continuous sintering furnace (pusher)', prefix: 'SF', group: 'Powder consolidation', w: 152, h: 72, course: true},
		// Primary and secondary metallurgy (added 0.14.6): loosely after steelmaking texts, ASM figures and smelting patents
		eaf: {label: 'Electric arc furnace (EAF)', prefix: 'EAF', group: 'Primary & secondary metals', w: 104, h: 108, course: true},
		bof: {label: 'Basic oxygen converter (BOF)', prefix: 'BOF', group: 'Primary & secondary metals', w: 88, h: 112, course: true},
		blastFurnace: {label: 'Blast furnace', prefix: 'BLF', group: 'Primary & secondary metals', w: 92, h: 128, course: true},
		ladleFurnace: {label: 'Ladle furnace (LMF)', prefix: 'LF', group: 'Primary & secondary metals', w: 92, h: 108, course: true},
		rhDegasser: {label: 'RH vacuum degasser', prefix: 'RH', group: 'Primary & secondary metals', w: 92, h: 116, course: true},
		hallCell: {label: 'Electrolysis cell (Hall-Héroult)', prefix: 'EC', group: 'Primary & secondary metals', w: 144, h: 84, course: true},
		varFurnace: {label: 'Vacuum arc remelting (VAR)', prefix: 'VAR', group: 'Primary & secondary metals', w: 80, h: 120, course: true},
		// Metal forming (added 0.14.7): loosely after rolling and extrusion patents and textbook forming sketches
		reheatFurnace: {label: 'Reheating furnace (walking beam)', prefix: 'RHF', group: 'Metal forming', w: 152, h: 72, course: true},
		rollingStand: {label: 'Rolling mill stand (4-high)', prefix: 'RM', group: 'Metal forming', w: 92, h: 108, course: true},
		coiler: {label: 'Coiler / uncoiler', prefix: 'CL', group: 'Metal forming', w: 92, h: 100, course: true},
		extrusionPress: {label: 'Extrusion press (direct)', prefix: 'XP', group: 'Metal forming', w: 152, h: 60, course: true},
		forgingHammer: {label: 'Forging hammer / press (open die)', prefix: 'FH', group: 'Metal forming', w: 84, h: 116, course: true},
		wireDrawing: {label: 'Wire drawing (die and capstan)', prefix: 'WD', group: 'Metal forming', w: 124, h: 72, course: true},
		stampingPress: {label: 'Stamping press (punch and die)', prefix: 'STP', group: 'Metal forming', w: 96, h: 112, course: true},
		// Surface engineering and finishing (added 0.14.8): loosely after galvanizing and plating patents and equipment sketches
		picklingTank: {label: 'Pickling tank (acid, lip extraction)', prefix: 'PK', group: 'Surface engineering', w: 104, h: 92, course: true},
		galvanizingKettle: {label: 'Hot-dip galvanizing kettle', prefix: 'HDG', group: 'Surface engineering', w: 104, h: 100, course: true},
		electrolyticTank: {label: 'Electroplating / anodising tank', prefix: 'ET', group: 'Surface engineering', w: 112, h: 104, course: true},
		shotBlast: {label: 'Shot blast cabinet', prefix: 'SBL', group: 'Surface engineering', w: 104, h: 100, course: true},
		sprayBooth: {label: 'Paint / powder coating booth', prefix: 'PB', group: 'Surface engineering', w: 112, h: 92, course: true},
		thermalSpray: {label: 'Thermal spray (plasma / HVOF)', prefix: 'TS', group: 'Surface engineering', w: 112, h: 76, course: true},
		pvdChamber: {label: 'PVD sputtering chamber', prefix: 'PVD', group: 'Surface engineering', w: 104, h: 104, course: true},
		tunnelKiln: {label: 'Tunnel kiln (kiln cars)', prefix: 'TK', group: 'Ceramics & glass', w: 148, h: 68, course: true},
		shuttleKiln: {label: 'Shuttle / periodic kiln', prefix: 'SK', group: 'Ceramics & glass', w: 100, h: 88, course: true},
		glassTank: {label: 'Glass melting tank (regenerative)', prefix: 'GMF', group: 'Ceramics & glass', w: 152, h: 80, course: true},
		floatBath: {label: 'Float bath (tin)', prefix: 'FB', group: 'Ceramics & glass', w: 160, h: 56, course: true},
		annealingLehr: {label: 'Annealing lehr (roller)', prefix: 'LHR', group: 'Ceramics & glass', w: 156, h: 52, course: true},
		slipCasting: {label: 'Slip casting (plaster / pressure mould)', prefix: 'SC', group: 'Ceramics & glass', w: 92, h: 88, course: true},
		isMachine: {label: 'Glass container forming (IS machine)', prefix: 'IS', group: 'Ceramics & glass', w: 116, h: 96, course: true}
	};

	// General process equipment, drawn with draw.io's own Process Engineering shapes (Apache 2.0,
	// shipped with draw.io). Columns: key, draw.io library, shape name, label, tag prefix, w, h.
	// Prefixes follow the usual PFD convention (P pump, E exchanger, C compressor, R reactor,
	// TK tank, V vessel) plus common mineral-processing ones (CR crusher, ML mill, SC screen, CY cyclone).
	var PROCESS_GROUPS = [
		['Size reduction', [
			['crusherJaw', 'crushers_grinding', 'Crusher (Jaw)', 'Jaw crusher', 'CR', 100, 60],
			['crusherCone', 'crushers_grinding', 'Crusher (Cone)', 'Cone crusher', 'CR', 100, 60],
			['crusherImpact', 'crushers_grinding', 'Crusher (Impact)', 'Impact crusher', 'CR', 100, 60],
			['crusherRoll', 'crushers_grinding', 'Crusher (Roller)', 'Roll crusher', 'CR', 100, 60],
			['mill', 'crushers_grinding', 'Mill, Pulverizer', 'Mill / pulverizer', 'ML', 100, 60],
			['millHammer', 'crushers_grinding', 'Mill, Pulverizer (Hammer)', 'Hammer mill', 'ML', 100, 60],
			['millRoller', 'crushers_grinding', 'Mill (Roller)', 'Roller mill', 'ML', 100, 60]]],
		['Screening & separation', [
			['screenVib', 'misc', 'Screening Device, Sieve, Strainer (Vibrating)', 'Vibrating screen', 'SC', 64, 96],
			['trommel', 'misc', 'Rotary Screen', 'Trommel (rotary screen)', 'SC', 100, 65],
			['cyclone', 'separators', 'Separator (Cyclone)', 'Cyclone', 'CY', 64, 96],
			['magPermanent', 'separators', 'Separator (Permanent Magnet)', 'Magnetic separator (permanent)', 'MS', 64, 96],
			['magElectro', 'separators', 'Separator (Electromagnetic)', 'Magnetic separator (electro)', 'MS', 64, 96],
			['airClassifier', 'misc', 'Air Separator', 'Air classifier', 'AC', 56, 90],
			['settlingChamber', 'separators', 'Gravity Separator, Settling Chamber', 'Settling chamber', 'SE', 64, 96],
			['decanter', 'centrifuges', 'Centrifuge, Decanter (Screw, Solid Shell)', 'Decanter centrifuge', 'CF', 99, 90]]],
		['Solids handling', [
			['beltConveyorIso', 'misc', 'Conveyor (Belt)', 'Belt conveyor', 'CV', 160, 40],
			['screwConveyor', 'misc', 'Conveyor (Screw, Closed)', 'Screw conveyor', 'CV', 165, 60],
			['bucketElevator', 'misc', 'Bucket Elevator', 'Bucket elevator', 'BE', 39, 120],
			['rotaryFeeder', 'feeders', 'Proportional Feeder (Rotary Valve)', 'Rotary valve feeder', 'FD', 70, 70],
			['pelletizer', 'shaping_machines', 'Pelletizing Disc', 'Pelletizing disc', 'PZ', 100, 60],
			['rollerPress', 'shaping_machines', 'Press (Roller)', 'Roller press / briquetter', 'PR', 100, 60]]],
		['Thermal', [
			['furnaceIso', 'vessels', 'Furnace', 'Furnace (generic)', 'F', 80, 99],
			['combustionChamber', 'misc', 'Combustion Chamber', 'Combustion chamber', 'F', 104, 80],
			['burner', 'misc', 'Firing System, Burner', 'Burner', 'BU', 70, 70],
			['rotaryDryer', 'driers', 'Rotary Drum Drier, Tumbling Drier', 'Rotary dryer', 'D', 71, 100],
			['fluidBedDryer', 'driers', 'Drier (Fluidized Bed)', 'Fluidized-bed dryer', 'D', 71, 100],
			['electricHeater', 'heat_exchangers', 'Electric Heater', 'Electric heater', 'H', 98, 70],
			['shellTube', 'heat_exchangers', 'Shell and Tube Heat Exchanger 1', 'Shell-and-tube heat exchanger', 'E', 60, 60],
			['plateHx', 'heat_exchangers', 'Plate and Frame Heat Exchanger', 'Plate heat exchanger', 'E', 75, 90],
			['cooler', 'misc', 'Cooler', 'Cooler', 'E', 64, 68],
			['coolingTower', 'misc', 'Cooling Tower (Wet, Induced Draught)', 'Cooling tower', 'CT', 75, 90]]],
		['Storage', [
			['bunker', 'vessels', 'Bunker (Conical Bottom)', 'Bunker / hopper', 'BN', 90, 90],
			['storageBin', 'misc', 'Bin', 'Storage bin / skip', 'BN', 100, 65],
			['openStorage', 'vessels', 'Open Bulk Storage', 'Stockpile / scrap yard', 'SP', 100, 50],
			['tank', 'vessels', 'Tank (Conical Roof)', 'Storage tank', 'TK', 80, 72],
			['gasHolder', 'vessels', 'Gas Holder', 'Gas holder', 'GH', 80, 80],
			['storageSphere', 'vessels', 'Storage Sphere', 'Storage sphere (pressurised gas)', 'TK', 80, 80],
			['gasBottle', 'vessels', 'Gas Bottle', 'Gas cylinder / bottle bank', 'GC', 30, 80]]],
		['Tanks & reactors', [
			['tankConical', 'vessels', 'Tank (Conical Bottom)', 'Conical-bottom tank', 'TK', 80, 80],
			['thickener', 'vessels', 'Settling Tank', 'Thickener / settling tank', 'TH', 100, 80],
			['reactor', 'vessels', 'Jacketed Mixing Vessel', 'Jacketed reactor', 'R', 57, 100],
			['pressureVessel', 'vessels', 'Pressurized Vessel', 'Pressure vessel', 'V', 50, 100]]],
		['Pumps, fans & gas cleaning', [
			['pump', 'pumps', 'Centrifugal Pump 1', 'Centrifugal pump', 'P', 52, 50],
			['vacuumPump', 'pumps', 'Vacuum Pump', 'Vacuum pump', 'P', 79, 40],
			['blower', 'pumps', 'Gas Blower', 'Blower', 'BL', 54, 50],
			['compressor', 'compressors', 'Centrifugal Compressor', 'Centrifugal compressor', 'C', 63, 60],
			['fanIso', 'misc', 'Fan', 'Fan', 'FN', 60, 60],
			['esp', 'separators', 'Separator (Electrostatic Precipitator)', 'Electrostatic precipitator', 'EP', 64, 96],
			['wetScrubber', 'separators', 'Separator (Wet Scrubber)', 'Wet scrubber', 'SB', 64, 96],
			['venturiScrubber', 'separators', 'Separator (Venturi Scrubber)', 'Venturi scrubber', 'SB', 64, 96],
			['bagFilter', 'filters', 'Gas Filter (Bag, Candle, Cartridge)', 'Bag filter', 'BH', 45, 90],
			['drumFilter', 'filters', 'Liquid Filter (Rotary, Drum or Disc)', 'Rotary drum filter', 'FL', 45, 90],
			['filterPress', 'filters', 'Press Filter', 'Filter press', 'FL', 100, 50],
			['stack', 'misc', 'Stack, Chimney', 'Stack', 'ST', 48, 80]]]
	];

	PROCESS_GROUPS.forEach(function(g)
	{
		g[1].forEach(function(s)
		{
			TYPES[s[0]] = {label: s[3], prefix: s[4], group: g[0], w: s[5], h: s[6], process: true,
				stencil: 'mxgraph.pid.' + s[1] + '.' + s[2].toLowerCase().replace(/ /g, '_')};
		});
	});

	// Course symbols removed in v0.4.0 because draw.io's library has an equivalent. Cells from older
	// diagrams keep their picture (it's stored in the cell); this only names what replaced them.
	var RETIRED = {baghouse: 'bagFilter', fan: 'fanIso', hx: 'shellTube', bin: 'bunker', conveyor: 'beltConveyorIso'};

	// The symbol type of an existing cell, following RETIRED for cells from older versions
	function cellType(key)
	{
		return TYPES[key] || TYPES[RETIRED[key]] || null;
	}

	// Section names used in the palette and the Add equipment dialog
	var SECTION = {course: 'Course symbols (not ISO)', process: 'Process equipment (draw.io library)', mine: 'My symbols'};

	function sectionOf(T)
	{
		return T.img != null ? SECTION.mine : T.process ? SECTION.process : SECTION.course;
	}

	var BOUNDS = {feed: 'Feed', product: 'Product', waste: 'By-product / waste', emission: 'Emission', utility: 'Utility',
		junction: 'Split / merge point', offpage: 'Off-page connector'};
	var BOUND_CAPTION = {feed: 'FEED', product: 'PRODUCT', waste: 'BY-PRODUCT', emission: 'EMISSION', utility: 'UTILITY',
		junction: '', offpage: 'PAGE'};
	var BOUND_W = 116, BOUND_H = 40, JUNCTION_D = 12;

	function boundSize(btype) { return (btype == 'junction') ? {w: JUNCTION_D, h: JUNCTION_D} : {w: BOUND_W, h: BOUND_H}; }
	var PHASES = ['Solid', 'Liquid', 'Gas', 'Slag / dross', 'Mixed'];

	var INK = '#1f2a37';

	// Symbols and boundaries are SVG images, which draw.io's dark mode doesn't recolour. The browser
	// gives an SVG image the colour scheme of the canvas it sits on, so the images switch themselves,
	// to the colours draw.io gives INK and white on a dark canvas. DARK_SCHEME marks images that do.
	var DARK_INK = '#c2cbd6', DARK_PAPER = '#121212';
	var DARK_SCHEME = '@media (prefers-color-scheme:dark){';
	var SVG_CSS = '.s{fill:#fff;stroke:' + INK + ';stroke-width:1.6;stroke-linejoin:round}' +
		'.l{fill:none;stroke:' + INK + ';stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}' +
		'.dash{fill:none;stroke:' + INK + ';stroke-width:1.4;stroke-dasharray:3 3}.hatch{fill:url(#h);stroke:' + INK + ';stroke-width:1.2}' +
		'.hp{stroke:' + INK + '}.ink{fill:' + INK + '}' + DARK_SCHEME + '.s{fill:' + DARK_PAPER + '}.s,.l,.dash,.hatch,.hp{stroke:' + DARK_INK + '}' +
		'.ink{fill:' + DARK_INK + '}}';

	// Symbol bodies, drawn around (0, 0) inside each type's w x h box
	function glyph(t)
	{
		switch (t)
		{
			case 'shredder': return '<rect class="s" x="-46" y="-34" width="92" height="68" rx="4"/><path class="s" d="M-30 -34L-20 -22H20L30 -34"/><circle class="s" cx="-18" cy="8" r="16"/><circle class="s" cx="18" cy="8" r="16"/><path class="l" d="M-29 -3L-7 19M-7 -3L-29 19M7 -3L29 19M29 -3L7 19"/>';
			case 'magsep': return '<path class="s" d="M-38 -14H16A14 14 0 0 1 16 14H-38A14 14 0 0 1 -38 -14Z"/><circle class="s" cx="16" cy="0" r="11"/><path class="l" d="M11 -4V2A5 5 0 0 0 21 2V-4"/><circle class="s" cx="-38" cy="0" r="7"/><path class="l" d="M-30 -20h6m4 0h6m4 0h6"/><path class="l" d="M32 8L44 30M20 16L22 32"/>';
			case 'eddy': return '<path class="s" d="M-38 -14H16A14 14 0 0 1 16 14H-38A14 14 0 0 1 -38 -14Z"/><circle class="s" cx="16" cy="0" r="11"/><circle class="l" cx="16" cy="0" r="6"/><circle class="l" cx="16" cy="0" r="2"/><circle class="s" cx="-38" cy="0" r="7"/><path class="l" d="M30 -4Q42 -10 46 4M22 16L24 32"/>';
			case 'kiln': return '<g transform="rotate(-7)"><rect class="s" x="-50" y="-15" width="100" height="30" rx="7"/><path class="l" d="M-24 -19V19M22 -19V19"/></g><path class="l" d="M-44 28H44M-24 22V28M22 18V28"/>';
			case 'rotary': return '<path class="s" d="M-40 -22H40A9 22 0 0 1 40 22H-40A9 22 0 0 1 -40 -22Z"/><ellipse class="s" cx="-40" cy="0" rx="9" ry="22"/><path class="l" d="M-31 8H45M-16 -26V26M18 -26V26M-46 34H46"/>';
			case 'reverb': return '<rect class="s" x="26" y="-40" width="12" height="22"/><path class="s" d="M-52 38V-2Q0 -44 52 -2V38Z"/><path class="l" d="M-46 16H46"/>';
			case 'induction': return '<path class="s" d="M-22 -36H22L17 36H-17Z"/><path class="l" d="M-19.5 -4H19.5"/><path class="l" d="M-34 -28H-26M-34 -16H-26M-34 -4H-26M-34 8H-26M-34 20H-26M26 -28H34M26 -16H34M26 -4H34M26 8H34M26 20H34"/>';
			case 'holding': return '<rect class="s" x="-48" y="-26" width="96" height="60" rx="3"/><path class="l" d="M-42 10H42M-48 -12H48"/><rect class="s" x="32" y="-6" width="10" height="14"/>';
			case 'degasser': return '<path class="s" d="M-38 -18V30H38V-18"/><path class="l" d="M-38 -6H38M0 -36V16"/><rect class="s" x="-8" y="-36" width="16" height="10" rx="1"/><rect class="s" x="-12" y="15" width="24" height="6" rx="2"/><circle class="s" cx="-16" cy="6" r="3"/><circle class="s" cx="-22" cy="-1" r="2.5"/><circle class="s" cx="18" cy="5" r="3"/><circle class="s" cx="24" cy="-1" r="2.5"/><circle class="s" cx="12" cy="-2" r="2"/>';
			// Stacked ingots under a roof line: a product store or yard
			case 'yard': return '<path class="l" d="M-48 -28H48"/><path class="l" d="M-48 30H48"/>' +
				'<rect class="s" x="-40" y="16" width="24" height="14"/><rect class="s" x="-12" y="16" width="24" height="14"/><rect class="s" x="16" y="16" width="24" height="14"/>' +
				'<rect class="s" x="-26" y="2" width="24" height="14"/><rect class="s" x="2" y="2" width="24" height="14"/><rect class="s" x="-12" y="-12" width="24" height="14"/>';
			// Flask split at the parting line, sand hatched, with pouring cup, sprue, runner, cavity and riser
			case 'sandMould': return '<rect class="hatch" x="-44" y="-26" width="88" height="58"/><path class="l" d="M-48 4H48"/>' +
				'<path class="s" d="M-42 -38H-24L-29 -26H-37Z"/><rect class="s" x="-36" y="-26" width="6" height="30"/><rect class="s" x="-36" y="4" width="20" height="5"/>' +
				'<path class="s" d="M-16 -8H24V16H-16Z"/><rect class="s" x="28" y="-26" width="9" height="30"/><path class="l" d="M24 4H28"/>';
			// Shallow pan with two upright mulling wheels on a driven cross-arm
			case 'muller': return '<path class="s" d="M-42 -2V30H42V-2"/><path class="l" d="M0 -26V14M-26 -8H26"/>' +
				'<ellipse class="s" cx="-20" cy="10" rx="7" ry="14"/><ellipse class="s" cx="20" cy="10" rx="7" ry="14"/>' +
				'<rect class="s" x="-9" y="-36" width="18" height="11" rx="1"/>';
			// Mould on a vibrating grate deck on springs, sand falling to a hopper below
			case 'shakeout': return '<rect class="s" x="-18" y="-34" width="36" height="20"/><path class="l" d="M-18 -24H18"/>' +
				'<rect class="s" x="-48" y="-14" width="96" height="7"/><path class="l" d="M-36 -14V-7M-24 -14V-7M-12 -14V-7M0 -14V-7M12 -14V-7M24 -14V-7M36 -14V-7"/>' +
				'<path class="l" d="M-40 -7l-4 3l8 3l-8 3l8 3l-4 3M40 -7l4 3l-8 3l8 3l-8 3l4 3"/><path class="s" d="M-26 12H26L10 34H-10Z"/>' +
				'<path class="l" d="M-52 -30l6 4l-6 4M52 -30l-6 4l6 4"/>';
			// Cold-chamber machine: clamp cylinder, moving and fixed platens on tie bars, die halves, shot sleeve and plunger
			case 'hpdc': return '<rect class="s" x="-60" y="-10" width="12" height="20"/><path class="l" d="M-48 0H-38M-56 -26H22M-56 26H22"/>' +
				'<rect class="s" x="-38" y="-32" width="8" height="64"/><rect class="s" x="-6" y="-32" width="8" height="64"/>' +
				'<rect class="s" x="-30" y="-18" width="11" height="36"/><rect class="s" x="-17" y="-18" width="11" height="36"/><path class="l" d="M-19 -8V8"/>' +
				'<rect class="s" x="2" y="-5" width="40" height="10"/><path class="s" d="M14 -14H24L21 -5H17Z"/><rect class="s" x="34" y="-4" width="6" height="8"/>' +
				'<path class="l" d="M40 0H58"/><rect class="s" x="50" y="-7" width="10" height="14"/>';
			// Two die halves on a tilting frame, pouring cup on top, pivot below and a tilt arrow
			case 'gravityDie': return '<rect class="s" x="-32" y="-24" width="30" height="46"/><rect class="s" x="2" y="-24" width="30" height="46"/>' +
				'<path class="s" d="M-14 -8H14V12H-14Z"/><path class="s" d="M-8 -36H8L4 -24H-4Z"/><path class="l" d="M0 -24V-8"/>' +
				'<path class="l" d="M0 22V32M-22 38H22"/><circle class="s" cx="0" cy="32" r="4"/>' +
				'<path class="l" d="M34 -36A40 40 0 0 1 44 -14"/><path class="l" d="M39 -18L44 -14L46 -20"/>';
			// Spinning tubular mould on rollers, metal poured in from one end; the cast tube wall inside
			case 'centrifugal': return '<path class="s" d="M-44 -18H40A6 18 0 0 1 40 18H-44A6 18 0 0 1 -44 -18Z"/><ellipse class="s" cx="-44" cy="0" rx="6" ry="18"/>' +
				'<path class="l" d="M-40 -9H44M-40 9H44"/><circle class="s" cx="-26" cy="26" r="6"/><circle class="s" cx="24" cy="26" r="6"/>' +
				'<path class="s" d="M58 -16L44 -4L47 -1L60 -12Z"/><path class="l" d="M-10 -26A10 4 0 1 1 6 -28"/><path class="l" d="M2 -32L6 -28L1 -25"/>';
			// Tundish over a short mould; the strand bends from vertical to horizontal through support rolls, then a cut-off torch
			case 'strandCaster': return '<path class="s" d="M-54 -46H-22L-26 -36H-50Z"/><path class="l" d="M-38 -36V-30"/>' +
				'<rect class="s" x="-44" y="-30" width="12" height="14"/>' +
				'<path class="l" d="M-44 -16V0A44 44 0 0 0 0 44H54M-32 -16V0A32 32 0 0 0 0 32H54"/>' +
				'<circle class="s" cx="-48" cy="-6" r="3"/><circle class="s" cx="-28" cy="-6" r="3"/><circle class="s" cx="-42" cy="18" r="3"/>' +
				'<circle class="s" cx="-24" cy="12" r="3"/><circle class="s" cx="-22" cy="38" r="3"/><circle class="s" cx="-10" cy="26" r="3"/>' +
				'<circle class="s" cx="8" cy="48" r="3"/><circle class="s" cx="8" cy="28" r="3"/><path class="l" d="M40 22V30M37 22H43"/>';
			// Heating chamber with radiant tubes beside a vestibule over an oil quench tank with an elevator
			case 'integralQuench': return '<rect class="s" x="-58" y="-40" width="62" height="46"/>' +
				'<path class="l" d="M-50 -32V-8A4 4 0 0 0 -42 -8V-32M-30 -32V-8A4 4 0 0 0 -22 -8V-32"/><rect class="s" x="-14" y="-18" width="14" height="16"/>' +
				'<rect class="s" x="4" y="-40" width="54" height="82"/><path class="l" d="M4 14q4.5 -3 9 0t9 0t9 0t9 0t9 0t9 0"/>' +
				'<path class="l" d="M31 -32V2M27 -2L31 2L35 -2M14 24H48"/>';
			// Open tank, liquid surface, a basket lowered on a hoist line, side-entry agitator
			case 'quenchTank': return '<path class="s" d="M-38 -22V36H38V-22"/><path class="l" d="M-38 -8q4.75 -3 9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0"/>' +
				'<path class="l" d="M-4 -40V0M-8 -34L-4 -30L0 -34"/><rect class="s" x="-18" y="0" width="28" height="18"/><path class="l" d="M-18 9H10M-4 0V18"/>' +
				'<path class="l" d="M38 24H24"/><ellipse class="s" cx="22" cy="24" rx="2.5" ry="8"/>';
			// Cylindrical vessel with domed end and door, hot zone with elements, quench fan, vacuum pump
			case 'vacuumFurnace': return '<path class="s" d="M-44 -28H38A14 28 0 0 1 38 28H-44Z"/><ellipse class="s" cx="-44" cy="0" rx="8" ry="28"/>' +
				'<rect class="s" x="-28" y="-17" width="48" height="34"/><path class="l" d="M-24 -12H16M-24 12H16"/>' +
				'<circle class="s" cx="40" cy="0" r="8"/><path class="l" d="M40 -8V8M32 0H48"/>' +
				'<path class="l" d="M-30 28V35M24 28V35M4 28V36H46"/><circle class="s" cx="52" cy="36" r="6"/><path class="l" d="M49 33L55 39"/>';
			// Muffle over a mesh belt running between two drums, burner tubes inside, parts on the belt
			case 'meshBelt': return '<rect class="s" x="-40" y="-26" width="78" height="32"/><path class="l" d="M-30 -22V-10A3 3 0 0 0 -24 -10V-22M-8 -22V-10A3 3 0 0 0 -2 -10V-22M14 -22V-10A3 3 0 0 0 20 -10V-22"/>' +
				'<path class="l" d="M-60 8H58M-60 22H58"/><circle class="s" cx="-60" cy="15" r="7"/><circle class="s" cx="58" cy="15" r="7"/>' +
				'<rect class="s" x="-56" y="1" width="7" height="7"/><rect class="s" x="-46" y="1" width="7" height="7"/><rect class="s" x="44" y="1" width="7" height="7"/>';
			// Cabinet with racks, a circulating fan and the air path down the side
			case 'ageingOven': return '<rect class="s" x="-42" y="-38" width="84" height="76"/><path class="l" d="M-34 -18H8M-34 -2H8M-34 14H8"/>' +
				'<circle class="s" cx="26" cy="-22" r="9"/><path class="l" d="M26 -31V-13M17 -22H35"/>' +
				'<path class="l" d="M26 -10V28H-30M-26 24L-30 28L-26 32"/>';
			// Insulated casing round a pot of molten salt with two immersed electrodes
			case 'saltBath': return '<rect class="s" x="-36" y="-28" width="72" height="64"/><path class="s" d="M-25 -28V26H25V-28"/>' +
				'<path class="l" d="M-25 -14q4.2 -3 8.4 0t8.4 0t8.4 0t8.4 0t8.4 0t8.4 0"/>' +
				'<rect class="s" x="-15" y="-40" width="6" height="48"/><rect class="s" x="9" y="-40" width="6" height="48"/>';
			// Shaft passing through a three-turn coil, spray-quench ring below, rotation arrow on top
			case 'inductionHardener': return '<rect class="s" x="-7" y="-46" width="14" height="92"/>' +
				'<path class="l" d="M-20 -14A20 5 0 0 0 20 -14M-20 -4A20 5 0 0 0 20 -4M-20 6A20 5 0 0 0 20 6M20 -14H32M20 6H32"/>' +
				'<ellipse class="l" cx="0" cy="26" rx="18" ry="4"/><path class="l" d="M-14 32L-9 28M14 32L9 28"/>' +
				'<path class="l" d="M-12 -42A12 3 0 1 0 12 -42"/><path class="l" d="M8 -47L12 -42L7 -40"/>';
			// Clamp cylinder, platens on tie bars, mould halves, then the injection unit: barrel with screw, heater bands, hopper, drive
			case 'injectionMoulding': return '<rect class="s" x="-70" y="-10" width="12" height="20"/><path class="l" d="M-58 0H-50M-66 -24H-13M-66 24H-13"/>' +
				'<rect class="s" x="-50" y="-30" width="7" height="60"/><rect class="s" x="-20" y="-30" width="7" height="60"/>' +
				'<rect class="s" x="-43" y="-16" width="11" height="32"/><rect class="s" x="-32" y="-16" width="12" height="32"/><path class="l" d="M-32 -6V6"/>' +
				'<rect class="s" x="-13" y="-6" width="56" height="12"/><path class="l" d="M-6 -6L-2 6M4 -6L8 6M14 -6L18 6M24 -6L28 6"/>' +
				'<rect class="l" x="-2" y="-9" width="6" height="18"/><rect class="l" x="16" y="-9" width="6" height="18"/>' +
				'<path class="s" d="M28 -28H44L39 -16H33Z"/><path class="l" d="M36 -16V-6"/><rect class="s" x="43" y="-10" width="16" height="20"/><path class="l" d="M59 0H66"/>';
			// Drive, barrel with screw flights and heater bands, feed hopper, die and extrudate
			case 'extruder': return '<rect class="s" x="-68" y="-12" width="16" height="24"/><path class="l" d="M-52 0H-48"/>' +
				'<path class="s" d="M-44 -30H-22L-28 -18H-38Z"/><path class="l" d="M-33 -18V-8"/>' +
				'<rect class="s" x="-48" y="-8" width="86" height="16"/><path class="l" d="M-40 -8L-34 8M-28 -8L-22 8M-16 -8L-10 8M-4 -8L2 8M8 -8L14 8M20 -8L26 8"/>' +
				'<rect class="l" x="-20" y="-11" width="6" height="22"/><rect class="l" x="4" y="-11" width="6" height="22"/>' +
				'<path class="s" d="M38 -13H48L56 -5V5L48 13H38Z"/><path class="l" d="M56 0H68"/>';
			// Die head extruding a parison between two open mould halves with bottle cavities, closing arrows
			case 'blowMoulding': return '<path class="s" d="M-12 -48H12V-36L4 -30H-4L-12 -36Z"/><path class="l" d="M-4 -30V30M4 -30V30"/>' +
				'<rect class="s" x="-44" y="-24" width="26" height="58"/><rect class="s" x="18" y="-24" width="26" height="58"/>' +
				'<path class="l" d="M-18 -18H-22V-10Q-30 -4 -30 6V26H-18M18 -18H22V-10Q30 -4 30 6V26H18"/>' +
				'<path class="l" d="M-50 4H-45M-48 1L-45 4L-48 7M50 4H45M48 1L45 4L48 7"/>';
			// Cylinder on a crosshead, ram, moving platen, heated mould halves with the charge, bed and columns
			case 'compressionPress': return '<rect class="s" x="-12" y="-52" width="24" height="12"/><rect class="s" x="-40" y="-40" width="80" height="9"/>' +
				'<path class="l" d="M-34 -31V20M34 -31V20M0 -31V-22"/><rect class="s" x="-30" y="-22" width="60" height="8"/>' +
				'<rect class="s" x="-22" y="-14" width="44" height="11"/><path class="l" d="M-18 -9H18"/>' +
				'<rect class="hatch" x="-12" y="0" width="24" height="7"/><rect class="s" x="-22" y="7" width="44" height="11"/><path class="l" d="M-18 13H18"/>' +
				'<rect class="s" x="-40" y="20" width="80" height="10"/><path class="l" d="M-34 30V44M34 30V44M-42 44H42"/>';
			// Heater bank radiating onto a clamped sheet formed over a mould, vacuum drawn from below
			case 'thermoformer': return '<rect class="s" x="-38" y="-44" width="76" height="10"/><path class="l" d="M-26 -32V-26M-9 -32V-26M9 -32V-26M26 -32V-26"/>' +
				'<rect class="s" x="-46" y="-20" width="8" height="8"/><rect class="s" x="38" y="-20" width="8" height="8"/>' +
				'<path class="s" d="M-24 18V4H24V18"/><path class="l" d="M-38 -16H-34Q-28 -16 -27 -2V1H27V-2Q28 -16 34 -16H38"/>' +
				'<rect class="s" x="-40" y="18" width="80" height="8"/><path class="l" d="M0 26V38H14"/><circle class="s" cx="20" cy="38" r="6"/><path class="l" d="M17 35L23 41"/>';
			// Pressure vessel with quick-opening door, part under a vacuum bag on a tool cart, vacuum line out, fan at the far end
			case 'autoclave': return '<path class="s" d="M-50 -30H44A14 30 0 0 1 44 30H-50Z"/><ellipse class="s" cx="-50" cy="0" rx="8" ry="30"/>' +
				'<path class="l" d="M-40 20H34"/><rect class="s" x="-32" y="4" width="52" height="6"/><circle class="s" cx="-24" cy="16" r="3"/><circle class="s" cx="12" cy="16" r="3"/>' +
				'<path class="l" d="M-28 4Q-6 -8 16 4M10 1L28 -12V-38"/><circle class="s" cx="46" cy="0" r="8"/><path class="l" d="M46 -8V8M38 0H54"/>';
			// Feed hopper over a cutting chamber: rotor with knives, screen below, outlet chute
			case 'granulator': return '<path class="s" d="M-32 -48H32L18 -26H-18Z"/><rect class="s" x="-24" y="-26" width="48" height="38"/>' +
				'<circle class="s" cx="0" cy="-8" r="11"/><path class="l" d="M0 -19V-24M0 3V8M-11 -8H-17M11 -8H17"/>' +
				'<path class="l" d="M-20 6A20 14 0 0 0 20 6"/><path class="s" d="M-16 12H16L9 32H-9Z"/><path class="l" d="M-30 46H30M-22 12V46M22 12V46"/>';
			// Induction crucible, melt guide tube through a gas plenum, spray cone in a tower with conical bottom, powder can, gas off-take
			case 'gasAtomiser': return '<path class="s" d="M-14 -60H14L11 -44H-11Z"/><path class="l" d="M-21 -56H-15M-20 -50H-14M15 -56H21M14 -50H20M0 -44V-36"/>' +
				'<rect class="s" x="-17" y="-36" width="34" height="6"/><path class="l" d="M17 -33H28"/>' +
				'<path class="s" d="M-26 -30V28L-8 44H8L26 28V-30Z"/><path class="l" d="M-2 -30L-15 12M2 -30L15 12"/>' +
				'<circle class="s" cx="-6" cy="2" r="1.6"/><circle class="s" cx="6" cy="-2" r="1.6"/><circle class="s" cx="0" cy="10" r="1.6"/><circle class="s" cx="-10" cy="16" r="1.6"/>' +
				'<rect class="s" x="-8" y="46" width="16" height="13"/><path class="l" d="M26 20H44"/>';
			// Tundish over a closed chamber, water jets from two manifolds meeting the melt stream, slurry and dewatering below
			case 'waterAtomiser': return '<path class="s" d="M-26 -55H26L20 -43H-20Z"/><path class="l" d="M0 -43V-38"/><rect class="s" x="-36" y="-40" width="72" height="64"/>' +
				'<rect class="s" x="-34" y="-36" width="7" height="8"/><rect class="s" x="27" y="-36" width="7" height="8"/>' +
				'<path class="l" d="M-27 -32L-3 -18M27 -32L3 -18M0 -38V-18M0 -18L-12 8M0 -18L12 8"/>' +
				'<path class="l" d="M-36 12q4.5 -3 9 0t9 0t9 0t9 0t9 0t9 0t9 0t9 0M0 24V36"/><rect class="s" x="-15" y="36" width="30" height="16"/><path class="l" d="M-11 44H11"/>';
			// Drive and rotating bar entering a chamber, plasma torch melting its end, droplets flung outward, powder outlet
			case 'prepAtomiser': return '<rect class="s" x="-22" y="-36" width="80" height="70" rx="4"/><rect class="s" x="-62" y="-10" width="9" height="20"/>' +
				'<rect class="s" x="-53" y="-6" width="45" height="12"/><path class="l" d="M-44 -11A6 11 0 1 1 -38 -11"/><path class="l" d="M-41 -15L-38 -11L-42 -9"/>' +
				'<path class="s" d="M52 -5H36L30 0L36 5H52Z"/><path class="l" d="M52 0H60M-8 -6Q0 -16 8 -24M-8 6Q2 14 10 22M-8 0H20"/>' +
				'<circle class="s" cx="10" cy="-27" r="2"/><circle class="s" cx="13" cy="25" r="2"/><circle class="s" cx="24" cy="-2" r="2"/>' +
				'<path class="s" d="M10 34H30L24 41H16Z"/>';
			// Melt stream onto a spinning disc on a motor shaft, droplets flung sideways, chamber with collection cone
			case 'discAtomiser': return '<path class="s" d="M-12 -51H12L8 -41H-8Z"/><rect class="s" x="-44" y="-34" width="88" height="62"/>' +
				'<path class="l" d="M0 -41V-20"/><rect class="s" x="-18" y="-20" width="36" height="4"/><path class="l" d="M0 -16V8"/><rect class="s" x="-8" y="8" width="16" height="12"/>' +
				'<path class="l" d="M-18 -19L-36 -26M18 -19L36 -26M-18 -17L-38 -12M18 -17L38 -12"/>' +
				'<path class="s" d="M-44 28L-10 44H10L44 28"/><path class="l" d="M0 44V51"/>';
			// V-shaped shell on a horizontal axle between two supports, discharge valve at the apex, rotation arrow
			case 'vBlender': return '<path class="l" d="M-48 -14H48M-44 -14V40M44 -14V40M-50 40H50"/>' +
				'<path class="s" d="M-38 -36L-6 20H6L38 -36L26 -40L0 6L-26 -40Z"/><rect class="s" x="-4" y="20" width="8" height="7"/>' +
				'<path class="l" d="M-16 33A16 5 0 0 0 16 33"/><path class="l" d="M11 30L16 33L12 37"/>';
			// Lid, stacked sieves (coarse to fine) and a pan, clamped on a vibrating base
			case 'sieveShaker': return '<rect class="s" x="-30" y="-46" width="60" height="6"/><path class="l" d="M-34 -46V30M34 -46V30"/>' +
				'<rect class="s" x="-26" y="-40" width="52" height="12"/><rect class="s" x="-26" y="-28" width="52" height="12"/>' +
				'<rect class="s" x="-26" y="-16" width="52" height="12"/><rect class="s" x="-26" y="-4" width="52" height="12"/>' +
				'<path class="l" d="M-22 -31H22M-22 -19H22M-22 -7H22M-22 5H22"/><rect class="s" x="-26" y="8" width="52" height="8"/>' +
				'<rect class="s" x="-32" y="30" width="64" height="14"/><path class="l" d="M-42 -14l-4 4l4 4M42 -14l4 4l-4 4"/>';
			// Laser and scan mirror over a build cylinder; powder supply piston, recoater and overflow
			case 'pbfPrinter': return '<rect class="s" x="-58" y="-52" width="22" height="12"/><path class="l" d="M-36 -46H-4M-9 -51L1 -41M-4 -46L3 -4"/>' +
				'<rect class="hatch" x="-54" y="-4" width="34" height="36"/><rect class="hatch" x="-14" y="-4" width="36" height="36"/>' +
				'<rect class="s" x="-6" y="2" width="20" height="16"/><rect class="s" x="-32" y="-12" width="7" height="8"/><path class="l" d="M-24 -8H-16M-19 -11L-16 -8L-19 -5"/>' +
				'<path class="s" d="M26 -4V24H46V-4"/><rect class="s" x="-54" y="32" width="34" height="5"/><rect class="s" x="-14" y="32" width="36" height="5"/>' +
				'<path class="l" d="M-37 37V52M4 37V52M-58 -4H48"/>';
			// Coaxial nozzle with laser beam and converging powder streams, melt pool on a deposit, tilt-rotate table
			case 'dedHead': return '<path class="l" d="M0 -52V-6M-28 -48L-10 -30M28 -48L10 -30"/><path class="s" d="M-14 -40H14L5 -14H-5Z"/>' +
				'<path class="l" d="M-5 -14L0 -4M5 -14L0 -4"/><rect class="s" x="-30" y="6" width="38" height="6"/><rect class="s" x="-30" y="0" width="30" height="6"/>' +
				'<ellipse class="s" cx="2" cy="1" rx="4" ry="3"/><path class="l" d="M10 -4H24M21 -7L24 -4L21 -1"/>' +
				'<rect class="s" x="-38" y="12" width="76" height="8"/><rect class="s" x="-20" y="20" width="40" height="8"/><circle class="s" cx="0" cy="36" r="5"/>' +
				'<path class="l" d="M0 41V48M-30 48H30"/>';
			// Robot arm with a welding torch building a layered wall on a table, wire feed to the torch
			case 'waam': return '<rect class="s" x="-46" y="30" width="22" height="14"/><path class="l" d="M-35 30V-8L6 -34L24 -16"/>' +
				'<circle class="s" cx="-35" cy="-8" r="4"/><circle class="s" cx="6" cy="-34" r="4"/><path class="s" d="M20 -20L30 -10L26 -6L16 -16Z"/>' +
				'<path class="l" d="M28 -8L31 -1M6 -34Q30 -46 30 -24"/><rect class="s" x="18" y="0" width="34" height="20"/><path class="l" d="M18 7H52M18 14H52"/>' +
				'<rect class="s" x="12" y="20" width="46" height="7"/><path class="l" d="M20 27V44M50 27V44"/>';
			// Gantry with a print head jetting binder onto a powder bed; recoater with powder hopper; build box on a piston
			case 'binderJet': return '<path class="l" d="M-58 -44H58M-17 -44V-40"/><rect class="s" x="-30" y="-40" width="26" height="12"/>' +
				'<path class="l" d="M-24 -28V-24M-17 -28V-24M-10 -28V-24"/><circle class="s" cx="-24" cy="-19" r="1.6"/><circle class="s" cx="-17" cy="-19" r="1.6"/><circle class="s" cx="-10" cy="-19" r="1.6"/>' +
				'<path class="s" d="M18 -40H36L29 -26H25Z"/><circle class="s" cx="27" cy="-17" r="6"/>' +
				'<rect class="hatch" x="-42" y="-10" width="84" height="40"/><rect class="s" x="-26" y="0" width="32" height="14"/>' +
				'<rect class="s" x="-42" y="30" width="84" height="6"/><path class="l" d="M0 36V48"/>';
			// Filament spool feeding a drive and hot end; nozzle over a part built in layers on a heated bed
			case 'fdmPrinter': return '<circle class="s" cx="-30" cy="-36" r="13"/><circle class="s" cx="-30" cy="-36" r="3"/>' +
				'<path class="l" d="M-17 -36Q2 -42 6 -30"/><rect class="s" x="-2" y="-30" width="18" height="14"/><rect class="s" x="0" y="-16" width="14" height="8"/>' +
				'<path class="s" d="M3 -8H11L7 -2Z"/><path class="s" d="M-16 26V8H24V26"/><path class="l" d="M-16 14H24M-16 20H24"/>' +
				'<rect class="s" x="-36" y="26" width="76" height="6"/><path class="l" d="M-32 37l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3"/>';
			// Bottom-up: part hanging from a platform on a Z-axis, resin vat, light projector below
			case 'vatPrinter': return '<path class="l" d="M0 -50V-22M12 -46V-30M9 -43L12 -46L15 -43M9 -33L12 -30L15 -33"/>' +
				'<rect class="s" x="-26" y="-22" width="52" height="6"/><rect class="s" x="-14" y="-16" width="28" height="18"/>' +
				'<path class="s" d="M-36 -6V16H36V-6"/><path class="l" d="M-36 -2q4.5 -3 9 0t9 0t9 0t9 0t9 0t9 0t9 0t9 0"/>' +
				'<rect class="s" x="-14" y="30" width="28" height="14"/><path class="l" d="M-8 30L-12 18M0 30V18M8 30L12 18"/>';
			// Inert glovebox with two glove ports, gas inlet, powder recovery hopper below
			case 'depowdering': return '<rect class="s" x="-46" y="-36" width="92" height="58"/><circle class="s" cx="-17" cy="-6" r="10"/><circle class="s" cx="17" cy="-6" r="10"/>' +
				'<path class="l" d="M46 -28H52M-40 22V44M40 22V44"/><path class="s" d="M-20 22H20L8 38H-8Z"/>';
			// Press frame; upper punch entering a die bore filled with powder, lower punch below
			case 'compactionPress': return '<rect class="s" x="-10" y="-52" width="20" height="10"/><rect class="s" x="-36" y="-42" width="72" height="8"/>' +
				'<path class="l" d="M-30 -34V24M30 -34V24"/><rect class="s" x="-6" y="-34" width="12" height="26"/>' +
				'<rect class="s" x="-26" y="-10" width="20" height="24"/><rect class="s" x="6" y="-10" width="20" height="24"/>' +
				'<rect class="hatch" x="-6" y="-8" width="12" height="14"/><rect class="s" x="-6" y="6" width="12" height="18"/>' +
				'<rect class="s" x="-36" y="24" width="72" height="8"/><path class="l" d="M-30 32V46M30 32V46M-40 46H40"/>';
			// Thick-walled vessel with closure plug, pressurising liquid round a flexible mould of powder, pump
			case 'cip': return '<rect class="s" x="-16" y="-50" width="32" height="8"/><rect class="s" x="-30" y="-42" width="60" height="80" rx="6"/>' +
				'<rect class="s" x="-22" y="-34" width="44" height="64"/><path class="l" d="M-22 -26q5.5 -3 11 0t11 0t11 0t11 0"/>' +
				'<path class="s" d="M-11 -14Q-11 -18 -7 -18H7Q11 -18 11 -14V20H-11Z"/><rect class="hatch" x="-7" y="-14" width="14" height="30"/>' +
				'<path class="l" d="M30 20H38V30"/><circle class="s" cx="38" cy="36" r="6"/><path class="l" d="M35 33L41 39"/>';
			// Yoke frame round a wire-wound vessel with lids, internal heaters round the part, argon line out
			case 'hip': return '<rect class="s" x="-42" y="-52" width="84" height="104" rx="4"/><rect class="s" x="-30" y="-40" width="60" height="80"/>' +
				'<rect class="s" x="-20" y="-36" width="40" height="72"/><rect class="hatch" x="-20" y="-32" width="6" height="64"/><rect class="hatch" x="14" y="-32" width="6" height="64"/>' +
				'<rect class="s" x="-22" y="-38" width="44" height="6"/><rect class="s" x="-22" y="32" width="44" height="6"/>' +
				'<path class="l" d="M-9 -22l4 4l-4 4l4 4l-4 4l4 4l-4 4l4 4l-4 4M9 -22l-4 4l4 4l-4 4l4 4l-4 4l4 4l-4 4l4 4"/>' +
				'<rect class="s" x="-4" y="-6" width="8" height="12"/><path class="l" d="M20 -26H50"/>';
			// Vacuum chamber; rams and graphite punches pressing powder in a graphite die; pulsed DC supply
			case 'sps': return '<rect class="s" x="-40" y="-40" width="76" height="80" rx="4"/><rect class="s" x="-10" y="-56" width="20" height="38"/>' +
				'<rect class="s" x="-10" y="18" width="20" height="38"/><rect class="s" x="-6" y="-18" width="12" height="10"/><rect class="s" x="-6" y="8" width="12" height="10"/>' +
				'<rect class="s" x="-21" y="-12" width="15" height="24"/><rect class="s" x="6" y="-12" width="15" height="24"/><rect class="hatch" x="-6" y="-8" width="12" height="16"/>' +
				'<rect class="s" x="40" y="-9" width="16" height="18"/><path class="l" d="M43 4V-3H47V4H51V-3H53M10 -48H48V-9M10 48H48V9"/>';
			// Heated solvent tank with a parts rack, lid and reflux condenser
			case 'debinding': return '<rect class="s" x="-14" y="-46" width="28" height="18"/><path class="l" d="M-10 -40l4 8l4 -8l4 8l4 -8l4 8M0 -28V-24"/>' +
				'<rect class="s" x="-40" y="-24" width="80" height="6"/><path class="s" d="M-36 -18V40H36V-18"/>' +
				'<path class="l" d="M-36 -6q4.5 -3 9 0t9 0t9 0t9 0t9 0t9 0t9 0t9 0"/><rect class="s" x="-18" y="4" width="36" height="22"/>' +
				'<path class="l" d="M-18 15H18M-28 34l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3l4 -3l4 3"/>';
			// Pusher ram feeding trays along a hearth through debind (vent), sinter (radiant tubes) and cooling (water jacket) zones
			case 'sinterFurnace': return '<rect class="s" x="-66" y="-26" width="124" height="38"/><path class="l" d="M-30 -26V12M14 -26V12"/>' +
				'<path class="l" d="M-48 -26V-36M-52 -32L-48 -36L-44 -32"/>' +
				'<path class="l" d="M-22 -20V-6A3 3 0 0 0 -16 -6V-20M-4 -20V-6A3 3 0 0 0 2 -6V-20"/>' +
				'<path class="l" d="M20 -14q4.5 -3 9 0t9 0t9 0t9 0M20 -6q4.5 -3 9 0t9 0t9 0t9 0"/><path class="l" d="M-66 8H58"/>' +
				'<rect class="s" x="-60" y="1" width="11" height="7"/><rect class="s" x="-44" y="1" width="11" height="7"/><rect class="s" x="-22" y="1" width="11" height="7"/>' +
				'<rect class="s" x="2" y="1" width="11" height="7"/><rect class="s" x="30" y="1" width="11" height="7"/>' +
				'<rect class="s" x="-76" y="0" width="8" height="8"/><path class="l" d="M-68 4H-62"/>';
			// Bowl-shaped shell under a domed roof, three graphite electrodes, bath line, tap spout, rocker
			case 'eaf': return '<path class="s" d="M-40 -8V22Q-40 34 -28 34H28Q40 34 40 22V-8Z"/><path class="l" d="M-36 16H36"/>' +
				'<path class="s" d="M40 10H52L50 16H40Z"/><path class="s" d="M-46 -8Q0 -32 46 -8Z"/>' +
				'<rect class="s" x="-19" y="-52" width="6" height="40"/><rect class="s" x="-3" y="-54" width="6" height="42"/><rect class="s" x="13" y="-52" width="6" height="40"/>' +
				'<path class="l" d="M-30 34Q0 46 30 34M-42 50H42"/>';
			// Pear-shaped converter on trunnions, top-blown oxygen lance, bath and slag, taphole
			case 'bof': return '<path class="s" d="M-14 -40H14L28 -16V24Q28 38 0 40Q-28 38 -28 24V-16Z"/>' +
				'<rect class="s" x="-40" y="-3" width="12" height="9"/><rect class="s" x="28" y="-3" width="12" height="9"/>' +
				'<rect class="s" x="-3" y="-56" width="6" height="38"/><path class="l" d="M0 -18L-7 -4M0 -18L7 -4M-26 8H26M-26 15H26M21 -26L34 -33"/>';
			// Charging hopper, throat, stack with burden layers, bosh, hearth; bustle pipe and tuyeres; off-gas uptake; taphole
			case 'blastFurnace': return '<path class="s" d="M-8 -62H8L4 -54H-4Z"/><path class="s" d="M-14 -54H14L26 4L20 26V46H-20V26L-26 4Z"/>' +
				'<path class="l" d="M-15 -42H15M-17 -32H17M-19 -22H19M-21 -12H21M-23 -2H23M14 -50H32V-62"/>' +
				'<ellipse class="l" cx="0" cy="24" rx="36" ry="5"/><path class="l" d="M-32 26L-21 26M32 26L21 26M20 38H34"/>';
			// Ladle under a water-cooled roof with three electrodes, slag line, argon plug and bubbles
			case 'ladleFurnace': return '<path class="s" d="M-30 -16H30L24 40H-24Z"/><path class="l" d="M-28 -4H28"/>' +
				'<circle class="s" cx="12" cy="30" r="1.6"/><circle class="s" cx="10" cy="20" r="1.6"/><circle class="s" cx="13" cy="9" r="1.6"/>' +
				'<rect class="s" x="8" y="40" width="8" height="5"/><path class="l" d="M12 45V52"/><path class="s" d="M-38 -16Q0 -34 38 -16Z"/>' +
				'<rect class="s" x="-17" y="-52" width="6" height="36"/><rect class="s" x="-3" y="-54" width="6" height="38"/><rect class="s" x="11" y="-52" width="6" height="36"/>';
			// Vacuum vessel with off-take; up- and down-leg snorkels dipping into a ladle; argon lift gas; circulation arrows
			case 'rhDegasser': return '<path class="s" d="M-36 0H36L30 56H-30Z"/><path class="l" d="M-34 6H34"/>' +
				'<rect class="s" x="-24" y="-58" width="48" height="40" rx="4"/><path class="l" d="M24 -50H42"/>' +
				'<rect class="s" x="-17" y="-18" width="9" height="32"/><rect class="s" x="8" y="-18" width="9" height="32"/><path class="l" d="M-30 -10H-17"/>' +
				'<path class="l" d="M-12 -24V-44M-16 -40L-12 -44L-8 -40M12 -44V-24M8 -28L12 -24L16 -28"/>';
			// Shell with carbon cathode lining, metal pad, bath, anodes hanging from a beam, collector bars
			case 'hallCell': return '<rect class="s" x="-68" y="-6" width="136" height="42"/><rect class="hatch" x="-62" y="22" width="124" height="10"/>' +
				'<path class="l" d="M-62 14H62M-62 0H62M-68 28H-72M68 28H72"/><rect class="s" x="-62" y="-40" width="124" height="5"/>' +
				'<path class="l" d="M-41 -35V-18M-14 -35V-18M13 -35V-18M40 -35V-18"/>' +
				'<rect class="s" x="-50" y="-18" width="18" height="24"/><rect class="s" x="-23" y="-18" width="18" height="24"/>' +
				'<rect class="s" x="4" y="-18" width="18" height="24"/><rect class="s" x="31" y="-18" width="18" height="24"/>';
			// Vacuum head with stinger rod, consumable electrode over a water-jacketed copper crucible, growing ingot under a melt pool
			case 'varFurnace': return '<rect class="s" x="-24" y="-60" width="48" height="14"/><path class="l" d="M24 -54H38M0 -46V-30"/>' +
				'<rect class="s" x="-30" y="-16" width="60" height="74"/><rect class="s" x="-19" y="-12" width="38" height="66"/>' +
				'<rect class="hatch" x="-19" y="32" width="38" height="22"/><path class="l" d="M-19 32Q0 40 19 32M30 46H38M30 -6H38"/>' +
				'<rect class="s" x="-10" y="-30" width="20" height="46"/>';
			// Long furnace with slabs on skids, roof burners, charge and discharge arrows
			case 'reheatFurnace': return '<rect class="s" x="-66" y="-24" width="132" height="40"/><path class="l" d="M-62 6H62"/>' +
				'<rect class="s" x="-56" y="-2" width="14" height="8"/><rect class="s" x="-34" y="-2" width="14" height="8"/><rect class="s" x="-12" y="-2" width="14" height="8"/>' +
				'<rect class="s" x="10" y="-2" width="14" height="8"/><rect class="s" x="32" y="-2" width="14" height="8"/>' +
				'<path class="l" d="M-36 -24V-30M0 -24V-30M36 -24V-30M-76 2H-68M-71 -1L-68 2L-71 5M68 2H76M73 -1L76 2L73 5"/>' +
				'<circle class="s" cx="-36" cy="-33" r="3"/><circle class="s" cx="0" cy="-33" r="3"/><circle class="s" cx="36" cy="-33" r="3"/>';
			// Housing round two backup rolls and two work rolls; strip thinner on the exit side
			case 'rollingStand': return '<rect class="l" x="-34" y="-52" width="68" height="104" rx="3"/>' +
				'<circle class="s" cx="0" cy="-30" r="15"/><circle class="s" cx="0" cy="30" r="15"/><circle class="s" cx="0" cy="-8" r="7"/><circle class="s" cx="0" cy="8" r="7"/>' +
				'<path class="s" d="M-46 -3H-6L-4 0L-6 3H-46Z"/><path class="s" d="M4 -1.5H46V1.5H4Z"/>';
			// Coil wound on a mandrel, strip running in at the bottom, stand and rotation arrow
			case 'coiler': return '<circle class="s" cx="0" cy="-4" r="30"/><circle class="l" cx="0" cy="-4" r="23"/><circle class="l" cx="0" cy="-4" r="16"/>' +
				'<circle class="s" cx="0" cy="-4" r="8"/><path class="l" d="M-46 26H0M-24 26L-30 42M24 20L30 42M-40 42H40"/>' +
				'<path class="l" d="M-24 -42Q0 -56 24 -42M18 -46L24 -42L18 -39"/>';
			// Main cylinder and ram, dummy block, billet in the container, die and platen, extrudate
			case 'extrusionPress': return '<rect class="s" x="-76" y="-13" width="20" height="26"/><rect class="s" x="-56" y="-5" width="22" height="10"/>' +
				'<rect class="s" x="-34" y="-10" width="5" height="20"/><rect class="s" x="-34" y="-20" width="62" height="10"/><rect class="s" x="-34" y="10" width="62" height="10"/>' +
				'<rect class="hatch" x="-29" y="-10" width="47" height="20"/><rect class="s" x="18" y="-20" width="8" height="15"/><rect class="s" x="18" y="5" width="8" height="15"/>' +
				'<rect class="s" x="28" y="-26" width="7" height="21"/><rect class="s" x="28" y="5" width="7" height="21"/><path class="s" d="M26 -4H70V4H26Z"/>';
			// Frame with cylinder, ram and upper die striking a workpiece on the lower die and anvil
			case 'forgingHammer': return '<path class="l" d="M-30 -48V42M30 -48V42M-40 42H40M0 -44V-30M24 -40V-22M21 -25L24 -22L27 -25"/>' +
				'<rect class="s" x="-14" y="-58" width="28" height="14"/><rect class="s" x="-18" y="-30" width="36" height="14"/>' +
				'<rect class="s" x="-12" y="-16" width="24" height="6"/><rect class="hatch" x="-16" y="-10" width="32" height="10"/>' +
				'<rect class="s" x="-12" y="0" width="24" height="6"/><rect class="s" x="-24" y="6" width="48" height="26"/>';
			// Thick wire through a conical die in its holder, pulled onto a driven capstan
			case 'wireDrawing': return '<rect class="s" x="-20" y="-18" width="28" height="36"/><path class="l" d="M-16 -13L2 -3M-16 13L2 3"/>' +
				'<path class="s" d="M-60 -3H-16L2 -1.2V1.2L-16 3H-60Z"/><path class="l" d="M2 0H44"/>' +
				'<circle class="s" cx="44" cy="14" r="14"/><circle class="s" cx="44" cy="14" r="4"/>' +
				'<path class="l" d="M60 2A18 18 0 0 1 60 26M56 23L60 26L63 22"/>';
			// Straight-side press: crown and flywheel, slide with punch, strip over the die, bolster, bed
			case 'stampingPress': return '<rect class="s" x="-40" y="-54" width="80" height="14"/><circle class="s" cx="32" cy="-47" r="9"/>' +
				'<path class="l" d="M-36 -40V12M36 -40V12M-36 38V54M36 38V54"/><rect class="s" x="-26" y="-36" width="52" height="10"/>' +
				'<rect class="s" x="-8" y="-26" width="16" height="16"/><path class="l" d="M-48 -6H48"/>' +
				'<rect class="s" x="-26" y="-2" width="18" height="14"/><rect class="s" x="8" y="-2" width="18" height="14"/>' +
				'<rect class="s" x="-36" y="12" width="72" height="8"/><rect class="s" x="-40" y="20" width="80" height="18"/>';
			// Acid tank with a rack of parts on a hoist, lip extraction slots and duct
			case 'picklingTank': return '<path class="s" d="M-42 -14V38H42V-14"/><path class="l" d="M-42 -2q5.25 -3 10.5 0t10.5 0t10.5 0t10.5 0t10.5 0t10.5 0t10.5 0t10.5 0"/>' +
				'<path class="l" d="M-26 -42H26M0 -42V6M44 -22V-42"/><rect class="s" x="-16" y="6" width="32" height="20"/><path class="l" d="M-16 16H16"/>' +
				'<rect class="s" x="-50" y="-22" width="8" height="8"/><rect class="s" x="42" y="-22" width="8" height="8"/>';
			// Zinc kettle in a fired casing, work on a lifting bow being lowered from a hoist
			case 'galvanizingKettle': return '<rect class="s" x="-46" y="-8" width="92" height="54"/><path class="s" d="M-34 -8V38H34V-8"/>' +
				'<path class="l" d="M-34 4q4.25 -3 8.5 0t8.5 0t8.5 0t8.5 0t8.5 0t8.5 0t8.5 0t8.5 0"/>' +
				'<path class="l" d="M-42 30l2 -5l2 5M-42 14l2 -5l2 5M38 30l2 -5l2 5M38 14l2 -5l2 5"/>' +
				'<path class="l" d="M-30 -48H30M0 -48V-38M-18 -38H18M-18 -38V-32M18 -38V-32M32 -44V-26M29 -29L32 -26L35 -29"/>' +
				'<rect class="hatch" x="-20" y="-32" width="40" height="10"/>';
			// Rectifier feeding counter electrodes and a part on its own bus bar in an electrolyte tank, gas bubbles
			case 'electrolyticTank': return '<path class="s" d="M-46 -16V40H46V-16"/><path class="l" d="M-46 -4q5.75 -3 11.5 0t11.5 0t11.5 0t11.5 0t11.5 0t11.5 0t11.5 0t11.5 0"/>' +
				'<rect class="s" x="-16" y="-52" width="32" height="14"/><path class="l" d="M-11 -45H-5M-8 -48V-42M5 -45H11"/>' +
				'<path class="l" d="M-16 -45H-40V-28H40V-24M-34 -28V-12M34 -28V-12M0 -38V-22M-14 -22H14M0 -22V-4"/>' +
				'<rect class="s" x="-37" y="-12" width="6" height="42"/><rect class="s" x="31" y="-12" width="6" height="42"/><rect class="s" x="-10" y="-4" width="20" height="28"/>' +
				'<circle class="s" cx="-4" cy="30" r="1.5"/><circle class="s" cx="6" cy="34" r="1.5"/><circle class="s" cx="16" cy="28" r="1.5"/>';
			// Cabinet with a blast wheel throwing shot at a hung part, hopper, recycle elevator
			case 'shotBlast': return '<rect class="s" x="-38" y="-38" width="76" height="66"/><circle class="s" cx="-24" cy="-24" r="9"/>' +
				'<path class="l" d="M-24 -33V-15M-33 -24H-15M-16 -18L-4 -8M-14 -12L-4 2M-18 -14L-6 6M2 -38V-10"/><rect class="s" x="-6" y="-10" width="16" height="22"/>' +
				'<path class="s" d="M-38 28L-10 44H10L38 28"/><path class="l" d="M10 40H46V-30H38M43 -27L46 -30L49 -27"/>';
			// Booth on an overhead conveyor: hung part, spray gun and cone, filter wall, exhaust duct
			case 'sprayBooth': return '<path class="l" d="M-54 -42H44M-14 -42V-14"/><rect class="s" x="-50" y="-36" width="90" height="72"/>' +
				'<rect class="hatch" x="30" y="-30" width="8" height="60"/><path class="l" d="M40 -22H56M52 -25L56 -22L52 -19"/>' +
				'<path class="l" d="M-14 -36V-14"/><rect class="s" x="-22" y="-14" width="16" height="22"/>' +
				'<path class="s" d="M-48 0H-38L-34 -4V8L-38 4H-48Z"/><path class="l" d="M-34 2L-24 -10M-34 4L-24 16"/>';
			// Spray gun with feeds, plume of particles onto a rotating cylindrical part with a coating layer
			case 'thermalSpray': return '<rect class="s" x="-54" y="-9" width="26" height="18"/><path class="s" d="M-28 -5L-22 -2V2L-28 5Z"/>' +
				'<path class="l" d="M-48 -9V-22M-40 -9V-22M-44 9V22M-22 -2L14 -16M-22 2L14 16"/>' +
				'<circle class="s" cx="-4" cy="-2" r="1.6"/><circle class="s" cx="4" cy="5" r="1.6"/><circle class="s" cx="-10" cy="3" r="1.6"/>' +
				'<rect class="hatch" x="14" y="-18" width="5" height="36"/><rect class="s" x="19" y="-26" width="16" height="52"/>' +
				'<path class="l" d="M15 -32A12 4 0 0 0 39 -32M35 -36L39 -32L34 -30"/>';
			// Vacuum chamber with two sputter targets (magnets behind), rotating substrate table, gas in, pump below
			case 'pvdChamber': return '<rect class="s" x="-42" y="-42" width="84" height="78" rx="6"/><rect class="s" x="-46" y="-18" width="4" height="30"/><rect class="s" x="42" y="-18" width="4" height="30"/>' +
				'<rect class="hatch" x="-38" y="-22" width="6" height="38"/><rect class="hatch" x="32" y="-22" width="6" height="38"/>' +
				'<circle class="s" cx="0" cy="-2" r="13"/><rect class="s" x="-4" y="-20" width="8" height="6"/><rect class="s" x="-4" y="11" width="8" height="6"/>' +
				'<circle class="s" cx="-22" cy="-6" r="1.3"/><circle class="s" cx="-20" cy="6" r="1.3"/><circle class="s" cx="22" cy="0" r="1.3"/>' +
				'<path class="l" d="M42 -34H52M0 36V42"/><circle class="s" cx="0" cy="47" r="5"/>';
			// Long arched tunnel: stack at the cold end, burners over the firing zone, kiln cars of ware on a track
			case 'tunnelKiln': return '<path class="s" d="M-66 14V-12Q-66 -20 -58 -20H58Q66 -20 66 -12V14"/><path class="l" d="M-22 -20V-12M22 -20V-12"/>' +
				'<rect class="s" x="-60" y="-30" width="8" height="10"/><path class="l" d="M-10 -28V-20M0 -28V-20M10 -28V-20M-13 -28H-7M-3 -28H3M7 -28H13"/>' +
				'<rect class="s" x="-58" y="-6" width="12" height="10"/><rect class="s" x="-34" y="-6" width="12" height="10"/><rect class="s" x="-10" y="-6" width="12" height="10"/><rect class="s" x="14" y="-6" width="12" height="10"/><rect class="s" x="38" y="-6" width="12" height="10"/>' +
				'<path class="s" d="M-62 4H-42V10H-62ZM-38 4H-18V10H-38ZM-14 4H6V10H-14ZM10 4H30V10H10ZM34 4H54V10H34Z"/>' +
				'<path class="l" d="M-72 14H72M66 0H74M-40 24H40M36 21L40 24L36 27"/>';
			// Arched box kiln with a flue, side burners and one kiln car that runs out on rails
			case 'shuttleKiln': return '<path class="s" d="M-36 26V-18Q-36 -32 0 -32Q36 -32 36 -18V26"/><rect class="s" x="-5" y="-40" width="10" height="9"/>' +
				'<rect class="s" x="-46" y="-8" width="10" height="7"/><rect class="s" x="36" y="-8" width="10" height="7"/><path class="l" d="M-36 -4L-28 -2M36 -4L28 -2"/>' +
				'<rect class="s" x="-20" y="-14" width="14" height="22"/><rect class="s" x="6" y="-14" width="14" height="22"/><rect class="s" x="-26" y="8" width="52" height="8"/>' +
				'<circle class="s" cx="-17" cy="20" r="3.5"/><circle class="s" cx="17" cy="20" r="3.5"/><path class="l" d="M-46 26H48"/>';
			// End-port tank: batch hopper and blanket, crown over the melt, regenerator ports and flame, throat under the bridge wall, working end
			case 'glassTank': return '<path class="s" d="M-62 30V-6Q-62 -16 -50 -16H14Q24 -16 24 -10H56Q60 -10 60 -6V30Z"/>' +
				'<path class="l" d="M-62 2H22M27 2H60"/><rect class="hatch" x="-62" y="-3" width="22" height="5"/><rect class="s" x="22" y="-10" width="5" height="34"/>' +
				'<path class="s" d="M-70 -32H-52L-58 -22H-64Z"/><path class="l" d="M-61 -22V-10"/>' +
				'<rect class="hatch" x="-42" y="-38" width="48" height="10"/><path class="l" d="M-36 -28V-16M0 -28V-16M-34 -10Q-18 -2 -2 -10M60 20H72M68 17L72 20L68 23"/>';
			// Float bath: glass from the canal lip spreads as a ribbon on molten tin under a heated, gas-filled roof, lift-out rolls at the exit
			case 'floatBath': return '<rect class="s" x="-58" y="4" width="116" height="18"/><rect class="hatch" x="-54" y="9" width="108" height="9"/>' +
				'<path class="s" d="M-58 4V-14H58V4"/><path class="l" d="M-40 -14V-6M-20 -14V-6M0 -14V-6M20 -14V-6M40 -14V-6M8 -26V-14M5 -18L8 -14L11 -18"/>' +
				'<path class="l" d="M-76 -2H-62Q-56 -2 -54 6"/><rect class="s" x="-50" y="5" width="106" height="4"/>' +
				'<path class="l" d="M56 6H78M74 3L78 6L74 9"/><circle class="s" cx="64" cy="11" r="3"/><circle class="s" cx="72" cy="11" r="3"/>';
			// Long tunnel with ceiling baffles between zones, heater then cooling fans, ribbon carried through on rolls
			case 'annealingLehr': return '<rect class="s" x="-64" y="-6" width="128" height="28"/><path class="l" d="M-20 -6V6M20 -6V6"/>' +
				'<path class="l" d="M-56 0L-52 4L-48 0L-44 4L-40 0L-36 4L-32 0M0 -6V-14M40 -6V-14"/><circle class="s" cx="0" cy="-18" r="4"/><circle class="s" cx="40" cy="-18" r="4"/>' +
				'<circle class="s" cx="-56" cy="16" r="2.5"/><circle class="s" cx="-42" cy="16" r="2.5"/><circle class="s" cx="-28" cy="16" r="2.5"/><circle class="s" cx="-14" cy="16" r="2.5"/><circle class="s" cx="0" cy="16" r="2.5"/>' +
				'<circle class="s" cx="14" cy="16" r="2.5"/><circle class="s" cx="28" cy="16" r="2.5"/><circle class="s" cx="42" cy="16" r="2.5"/><circle class="s" cx="56" cy="16" r="2.5"/>' +
				'<path class="l" d="M-76 13H76M72 10L76 13L72 16"/>';
			// Porous plaster mould in two halves: slip fed from a stirred tank fills the cavity, a cast wall builds up, water drawn out, drain below
			case 'slipCasting': return '<rect class="hatch" x="-30" y="-20" width="60" height="50"/><path class="s" d="M-4 -20V-12H-16V20H16V-12H4V-20Z"/>' +
				'<path class="l" d="M-11 -7H11V15H-11ZM0 20V30M-30 6H-42M-38 3L-42 6L-38 9M30 6H42M38 3L42 6L38 9"/>' +
				'<path class="l" d="M0 -20V-32H22"/><rect class="s" x="22" y="-42" width="18" height="16"/><path class="l" d="M31 -46V-32M27 -32H35"/>' +
				'<path class="l" d="M0 30V36"/><path class="s" d="M-5 36L5 42V36L-5 42Z"/>';
			// Gob feeder (spout, plunger, shears) drops a gob into the blank mould; the parison is inverted into the blow mould; bottles leave on a conveyor
			case 'isMachine': return '<path class="s" d="M-56 -40H-22V-32H-34L-36 -26H-40L-42 -32H-56Z"/><path class="l" d="M-38 -46V-32M-46 -22L-30 -18M-46 -18L-30 -22"/>' +
				'<ellipse class="s" cx="-38" cy="-11" rx="3" ry="5"/><rect class="s" x="-48" y="-4" width="20" height="26"/><path class="l" d="M-38 -4V22"/><path class="s" d="M-42 2H-34V18H-42Z"/>' +
				'<path class="l" d="M-28 -6Q-8 -24 12 -8M8 -12L12 -8L7 -6M16 -16V-4M12 -16H20"/>' +
				'<rect class="s" x="4" y="-4" width="24" height="30"/><path class="s" d="M14 -4V2Q8 4 8 10V24H24V10Q24 4 18 2V-4Z"/>' +
				'<path class="l" d="M-56 36H54M50 33L54 36L50 39"/><path class="s" d="M38 35V27Q38 24 41 23V19H45V23Q48 24 48 27V35Z"/>';
			case 'filter': return '<rect class="s" x="-38" y="-26" width="76" height="52" rx="3"/><rect class="hatch" x="-26" y="-14" width="52" height="28"/>';
			case 'ladle': return '<path class="l" d="M-34 -14Q0 -58 34 -14"/><path class="s" d="M30 -24L38 -30L36 -20Z"/><path class="s" d="M-30 -24H30L24 34H-24Z"/><path class="l" d="M-28.5 -10H28.5"/>';
			case 'dccaster': return '<rect class="s" x="-46" y="-34" width="92" height="12"/><rect class="s" x="-16" y="-22" width="32" height="49"/><rect class="s" x="-32" y="27" width="64" height="8"/><path class="l" d="M0 35V41"/><path class="dash" d="M-26 -19L-18 -8M26 -19L18 -8"/>';
		}

		return '<rect class="s" x="-40" y="-30" width="80" height="60" rx="4"/>';
	}

	// thumb: heavier lines for the palette tile. The tile shrinks a symbol to about 30 px, which would
	// leave its 1.6-unit lines as faint hairlines next to draw.io's own shapes.
	function symbolSvg(type, thumb)
	{
		var T = TYPES[type], css = SVG_CSS;

		if (thumb)
		{
			var f = 0.75 * Math.max(T.w / 30, T.h / 28);

			css = css.replace(/(stroke-width:|stroke-dasharray:)([\d.]+)(?: ([\d.]+))?/g, function(m, key, a, b)
			{
				return key + (a * f).toFixed(2) + (b != null ? ' ' + (b * f).toFixed(2) : '');
			});
		}

		return '<svg xmlns="http://www.w3.org/2000/svg" width="' + T.w + '" height="' + T.h + '" viewBox="' +
			(-T.w / 2) + ' ' + (-T.h / 2) + ' ' + T.w + ' ' + T.h + '"><style>' + css + '</style>' +
			'<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
			'<path class="hp" d="M0 0V6" stroke-width="1"/></pattern></defs>' + glyph(type) + '</svg>';
	}

	function flagSvg(btype)
	{
		// A split or merge point is a dot
		if (btype == 'junction')
		{
			return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><style>' + SVG_CSS + '</style>' +
				'<circle class="ink" cx="12" cy="12" r="6"/></svg>';
		}

		// Every other boundary type uses the same outline; the caption (FEED, UTILITY…) tells them apart.
		// An off-page connector adds a second chevron at the tip.
		var w = BOUND_W, h = BOUND_H;

		return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><style>' + SVG_CSS + '</style>' +
			'<path class="s" d="M1 1H' + (w - 14) + 'L' + (w - 1) + ' ' + (h / 2) + 'L' + (w - 14) + ' ' + (h - 1) + 'H1Z" style="stroke-width:1.4"/>' +
			(btype == 'offpage' ? '<path class="l" d="M' + (w - 26) + ' 1L' + (w - 13) + ' ' + (h / 2) + 'L' + (w - 26) + ' ' + (h - 1) +
			'" style="stroke-width:1.4;stroke-linecap:butt"/>' : '') + '</svg>';
	}

	// draw.io style values use "data:<mime>,<base64>" (no ";base64", since ";" separates style keys)
	function styleImage(svg) { return 'data:image/svg+xml,' + btoa(svg); }
	function htmlImage(svg) { return 'data:image/svg+xml;base64,' + btoa(svg); }

	// Symbols students upload are kept per computer; the image itself is embedded in each cell's style
	var CUSTOM_KEY = '.pfd-tools-custom-symbols';

	function loadCustomTypes()
	{
		try
		{
			var list = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');

			for (var i = 0; i < list.length; i++)
			{
				var c = list[i];
				TYPES[c.key] = {label: c.label, prefix: c.prefix, group: 'My symbols', w: c.w, h: c.h, img: c.img};
			}
		}
		catch (e)
		{
			// Ignore unreadable storage
		}
	}

	function saveCustomTypes()
	{
		var list = [];

		for (var key in TYPES)
		{
			var T = TYPES[key];

			if (T.img != null)
			{
				list.push({key: key, label: T.label, prefix: T.prefix, w: T.w, h: T.h, img: T.img});
			}
		}

		try
		{
			localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
		}
		catch (e)
		{
			toast('This symbol is on the drawing but couldn’t be saved to My symbols (browser storage is full or blocked).');
		}
	}

	loadCustomTypes();

	function typeImage(type, forHtml, thumb)
	{
		var T = TYPES[type];

		if (T.img != null)
		{
			// Stored as a browser data URI; draw.io styles need the comma form without ";base64"
			return forHtml ? T.img : T.img.replace(';base64,', ',');
		}

		return forHtml ? htmlImage(symbolSvg(type, thumb)) : styleImage(symbolSvg(type, thumb));
	}

	// A small picture of a symbol for dialogs: draw.io stencils are drawn with draw.io's own
	// renderer; the plugin's symbols and uploads are images
	function typeThumb(type)
	{
		var T = TYPES[type];

		if (T.stencil != null)
		{
			var stencil = mxStencilRegistry.getStencil(T.stencil);

			if (stencil != null)
			{
				var svg = document.createElementNS(mxConstants.NS_SVG, 'svg');
				svg.setAttribute('viewBox', '-2 -2 ' + (T.w + 4) + ' ' + (T.h + 4));
				var g = document.createElementNS(mxConstants.NS_SVG, 'g');
				svg.appendChild(g);
				var c = new mxSvgCanvas2D(g);
				c.setStrokeColor(INK);
				c.setFillColor('#ffffff');
				c.setStrokeWidth(1.5);
				var shape = new mxShape(stencil);
				shape.style = {};
				stencil.drawShape(c, shape, 0, 0, T.w, T.h);

				return svg;
			}
		}

		return el('img', {src: typeImage(type, true), alt: ''});
	}

	// ---------------------------------------------------------------------------------
	// Cell helpers
	// ---------------------------------------------------------------------------------

	function makeObj(attrs)
	{
		var obj = mxUtils.createXmlDocument().createElement('object');

		for (var k in attrs)
		{
			if (attrs[k] != null)
			{
				obj.setAttribute(k, String(attrs[k]));
			}
		}

		return obj;
	}

	function attr(cell, name)
	{
		var v = (cell != null) ? cell.value : null;

		return (v != null && typeof v === 'object' && v.getAttribute != null) ? (v.getAttribute(name) || '') : '';
	}

	function setAttrs(cell, attrs)
	{
		var v = cell.value;

		// Nothing to change: no edit, so no undo step and no change to the file
		if (v != null && typeof v === 'object' && v.getAttribute != null && Object.keys(attrs).every(function(k)
		{
			return (attrs[k] == null) ? !v.hasAttribute(k) : v.getAttribute(k) === String(attrs[k]);
		}))
		{
			return;
		}

		var obj = (v != null && typeof v === 'object') ? v.cloneNode(true) : makeObj({label: (v != null) ? v : ''});

		for (var k in attrs)
		{
			if (attrs[k] == null)
			{
				obj.removeAttribute(k);
			}
			else
			{
				obj.setAttribute(k, String(attrs[k]));
			}
		}

		model.setValue(cell, obj);
	}

	// For cells on a page that isn't showing: changes the value in place (no undo; that page isn't
	// in the editor's model) and marks the page so draw.io saves it
	function setAttrsOnPage(page, cell, attrs)
	{
		var v = cell.value;

		if (v == null || typeof v !== 'object')
		{
			v = cell.value = makeObj({label: (v != null) ? v : ''});
		}

		for (var k in attrs)
		{
			if (attrs[k] == null) v.removeAttribute(k);
			else v.setAttribute(k, String(attrs[k]));
		}

		touchPage(page);
	}

	function role(cell) { return attr(cell, 'pfd'); }
	function isNode(cell) { return cell != null && model.isVertex(cell) && (role(cell) == 'equipment' || role(cell) == 'boundary'); }
	function isStream(cell) { return cell != null && model.isEdge(cell) && role(cell) == 'stream'; }
	function isEquipment(cell) { return cell != null && model.isVertex(cell) && role(cell) == 'equipment'; }

	// Clicking a stream's number marker means the stream
	function pfdTarget(cell)
	{
		if (cell != null && role(cell) == 'marker' && isStream(model.getParent(cell)))
		{
			return model.getParent(cell);
		}

		return (isNode(cell) || isStream(cell)) ? cell : null;
	}

	function allCells(fn) { return model.filterDescendants(fn); }
	function allEquipment() { return allCells(function(c) { return model.isVertex(c) && role(c) == 'equipment'; }); }
	function allNodes() { return allCells(isNode); }
	function allStreams() { return allCells(isStream); }

	// ---------------------------------------------------------------------------------
	// Other pages of the file. Tags and stream numbers are unique across all pages, and an
	// off-page connector carries a stream onto another page under the same number.
	// ---------------------------------------------------------------------------------

	function pageList() { return (ui.pages != null) ? ui.pages : []; }
	function isMultiPage() { return pageList().length > 1; }
	function pageName(p) { return (p != null && typeof p.getName === 'function' && p.getName()) ? p.getName() : 'Page ' + (pageList().indexOf(p) + 1); }
	function pageById(id) { return pageList().filter(function(p) { return p.getId() == id; })[0] || null; }

	function pageRoot(page)
	{
		if (page === ui.currentPage)
		{
			return model.root;
		}

		try
		{
			if (page.root == null && typeof ui.updatePageRoot === 'function') ui.updatePageRoot(page);
		}
		catch (e)
		{
			return null;
		}

		return page.root;
	}

	function cellsUnder(root, fn)
	{
		var out = [];

		(function walk(c)
		{
			for (var i = 0; i < ((c && c.children) || []).length; i++)
			{
				if (fn(c.children[i])) out.push(c.children[i]);
				walk(c.children[i]);
			}
		})(root);

		return out;
	}

	// [{page, cell}] for matching cells on the pages that aren't showing
	function otherPages(fn)
	{
		var out = [];

		pageList().forEach(function(p)
		{
			var r = (p === ui.currentPage) ? null : pageRoot(p);

			if (r != null) cellsUnder(r, fn).forEach(function(c) { out.push({page: p, cell: c}); });
		});

		return out;
	}

	// Changes cells on a page that isn't showing, so draw.io saves that page again. Those changes
	// aren't in the editor's model, so the file is also told it changed (autosave, unsaved warning,
	// co-editing); otherwise an edit that only touches other pages would never be saved.
	var touchTimer = null;

	function touchPage(page)
	{
		if (page !== ui.currentPage)
		{
			page.needsUpdate = true;

			if (touchTimer == null)
			{
				touchTimer = setTimeout(function()
				{
					touchTimer = null;
					var file = (typeof ui.getCurrentFile === 'function') ? ui.getCurrentFile() : null;

					if (file != null && typeof file.fileChanged === 'function' && (typeof file.isEditable !== 'function' || file.isEditable()))
					{
						file.fileChanged();
					}
				}, 0);
			}
		}
	}

	function isOffpage(c) { return c != null && role(c) == 'boundary' && attr(c, 'btype') == 'offpage'; }
	function isJunction(c) { return c != null && role(c) == 'boundary' && attr(c, 'btype') == 'junction'; }
	// A stream that runs into or out of an off-page connector shares its number with its other half
	function isContinuation(e) { return e != null && (isOffpage(e.source) || isOffpage(e.target)); }

	function nodeLabel(cell)
	{
		return isOffpage(cell) ? 'Off-page: ' + attr(cell, 'name') : isJunction(cell) ? 'Split / merge ' + attr(cell, 'name') :
			(role(cell) == 'boundary') ? attr(cell, 'name') : (attr(cell, 'tag') + ' ' + attr(cell, 'name'));
	}

	function nodeShort(cell)
	{
		return isOffpage(cell) ? 'Page: ' + attr(cell, 'name') : (role(cell) == 'boundary') ? attr(cell, 'name') : attr(cell, 'tag');
	}

	function num(v)
	{
		if (v == null)
		{
			return null;
		}

		if (typeof v === 'number')
		{
			return isFinite(v) ? v : null;
		}

		var t = String(v).replace(/[,\s]/g, '');

		if (t === '')
		{
			return null;
		}

		var n = Number(t);

		return isFinite(n) ? n : null;
	}

	// Equal stored values, allowing for rounding in unit conversions
	function sameVal(a, b)
	{
		return (a == null || b == null) ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
	}

	function fmt(v)
	{
		return (v == null || isNaN(v)) ? null : v.toLocaleString('en-US', {maximumFractionDigits: (Math.abs(v) < 100) ? 1 : 0});
	}

	// "8", "08", "S-8" and "s8" all name stream 8
	function keyNorm(v)
	{
		var k = String((v != null) ? v : '').trim().toUpperCase().replace(/^S-?(?=\d)/, '');

		return (/^\d+$/.test(k)) ? String(parseInt(k, 10)) : k;
	}

	// ---------------------------------------------------------------------------------
	// Tags and stream numbers
	// ---------------------------------------------------------------------------------

	// Course tag format: letters, area digit, two-digit number (F-203), with an optional suffix
	// for parallel units: F-203A, F-203B, or F-203A/B for one symbol standing for both
	var TAG_RE = /^[A-Z]{1,3}-\d{3}(?:[A-Z](?:\/[A-Z])*)?$/;

	// Equipment on every page
	function equipmentEverywhere()
	{
		return allEquipment().concat(otherPages(function(c) { return c.vertex && role(c) == 'equipment'; }).map(function(o) { return o.cell; }));
	}

	function genTag(prefix, area, exclude)
	{
		var a = String(Math.floor(area / 100));
		var max = 0;
		var eq = equipmentEverywhere();

		for (var i = 0; i < eq.length; i++)
		{
			var m = /^[A-Z]{1,3}-(\d)(\d{2})(?:[A-Z].*)?$/.exec(attr(eq[i], 'tag'));

			if (eq[i] !== exclude && m != null && m[1] == a)
			{
				max = Math.max(max, parseInt(m[2], 10));
			}
		}

		return prefix + '-' + a + String(max + 1).padStart(2, '0');
	}

	function checkTag(tag, self)
	{
		var t = tag.trim().toUpperCase();

		if (t == '')
		{
			return {level: 'err', text: 'Enter an equipment tag.'};
		}

		var eq = allEquipment();

		for (var i = 0; i < eq.length; i++)
		{
			if (eq[i] !== self && attr(eq[i], 'tag').toUpperCase() == t)
			{
				return {level: 'err', text: t + ' is already used by ' + (attr(eq[i], 'name') || 'another unit') + '.'};
			}
		}

		var other = otherPages(function(c) { return c.vertex && role(c) == 'equipment' && attr(c, 'tag').toUpperCase() == t; })[0];

		if (other != null)
		{
			return {level: 'err', text: t + ' is already used on ' + pageName(other.page) + ' by ' + (attr(other.cell, 'name') || 'another unit') + '.'};
		}

		if (!TAG_RE.test(t))
		{
			return {level: 'warn', text: 'This doesn\u2019t follow the course format (letters, area digit, two-digit number, e.g. F-203, ' +
				'or F-203A, F-203B for parallel units). You can keep it.'};
		}

		return {level: 'ok', text: ''};
	}

	function nextStreamNum(kind)
	{
		var streams = allStreams().concat(otherPages(isStream).map(function(o) { return o.cell; })), m = 0, i, r;

		for (i = 0; i < streams.length; i++)
		{
			var n = attr(streams[i], 'stream');

			if (kind == 'energy')
			{
				r = /^Q(\d+)$/i.exec(n);

				if (r != null)
				{
					m = Math.max(m, parseInt(r[1], 10));
				}
			}
			else if (/^\d+$/.test(n))
			{
				m = Math.max(m, parseInt(n, 10));
			}
		}

		return (kind == 'energy') ? 'Q' + (m + 1) : String(m + 1);
	}

	// cont: the stream being checked runs to or from an off-page connector
	function checkNum(n, self, cont)
	{
		var k = keyNorm(n);
		cont = (cont != null) ? cont : isContinuation(self);

		if (k == '')
		{
			return {level: 'err', text: 'Enter a stream number.'};
		}

		var streams = allStreams();

		for (var i = 0; i < streams.length; i++)
		{
			if (streams[i] !== self && keyNorm(attr(streams[i], 'stream')) == k)
			{
				return {level: 'err', text: 'Stream ' + attr(streams[i], 'stream') + ' already exists' +
					(attr(streams[i], 'description') ? ' (' + attr(streams[i], 'description') + ').' : '.')};
			}
		}

		// The same number on another page is only allowed for the two halves of an off-page continuation
		var other = otherPages(isStream).filter(function(o) { return keyNorm(attr(o.cell, 'stream')) == k; })[0];

		if (other != null)
		{
			if (cont && isContinuation(other.cell))
			{
				return {level: 'ok', text: 'Continues stream ' + attr(other.cell, 'stream') + ' on ' + pageName(other.page) + '.'};
			}

			return {level: 'err', text: 'Stream ' + attr(other.cell, 'stream') + ' is already on ' + pageName(other.page) +
				'. Numbers are shared across pages, except a stream carried by an off-page connector.'};
		}

		return {level: 'ok', text: ''};
	}

	// ---------------------------------------------------------------------------------
	// Page settings (stored on the page's root cell, so they travel with the file)
	// ---------------------------------------------------------------------------------

	var CFG_KEYS = ['pfdLabels', 'pfdTableFile', 'pfdTableSheet', 'pfdTablePath', 'pfdKeyCol', 'pfdFlowCol',
		'pfdTempCol', 'pfdDutyCol', 'pfdPhaseCol', 'pfdEnthalpyCol', 'pfdLastSync', 'pfdAutoSync', 'pfdHRef', 'pfdHUnit',
		'pfdEqFile', 'pfdEqSheet', 'pfdEqPath', 'pfdEqKeyCol', 'pfdEqPowerCol', 'pfdEqRxnCol', 'pfdEqDutyCol',
		'pfdEqShow', 'pfdEqHideZero', 'pfdEqLayout', 'pfdPressCol', 'pfdUFlow', 'pfdUTemp', 'pfdUPress', 'pfdUnitsV',
		'pfdDecFlow', 'pfdDecTemp', 'pfdDecPress', 'pfdDecEnergy', 'pfdStShow', 'pfdExtraCols', 'pfdLinkOnly'];
	// Settings that describe how the page looks, kept when tables are disconnected
	var DISPLAY_KEYS = ['pfdLabels', 'pfdHRef', 'pfdHUnit', 'pfdEqShow', 'pfdEqHideZero', 'pfdEqLayout', 'pfdUFlow', 'pfdUTemp',
		'pfdUPress', 'pfdUnitsV', 'pfdDecFlow', 'pfdDecTemp', 'pfdDecPress', 'pfdDecEnergy', 'pfdStShow', 'pfdExtraCols'];
	var EQ_LINK_KEYS = ['pfdEqFile', 'pfdEqSheet', 'pfdEqPath', 'pfdEqKeyCol', 'pfdEqPowerCol', 'pfdEqRxnCol', 'pfdEqDutyCol'];

	function getCfg()
	{
		var cfg = {};

		for (var i = 0; i < CFG_KEYS.length; i++)
		{
			cfg[CFG_KEYS[i]] = attr(model.root, CFG_KEYS[i]);
		}

		cfg.pfdLabels = cfg.pfdLabels || 'values';
		cfg.pfdHRef = cfg.pfdHRef || '25';
		// Display units (pfdHUnit is the energy unit; its name predates the other quantities)
		['flow', 'temp', 'pressure', 'energy'].forEach(function(q)
		{
			var Q = QTY[q];
			cfg[Q.cfg] = (Q.display.indexOf(cfg[Q.cfg]) >= 0) ? cfg[Q.cfg] : Q.display[0];
			cfg[Q.dec] = cfg[Q.dec] || 'auto';
		});
		// Which stream values go on labels: F mass flow, T temperature, P pressure, H enthalpy ('-' = none)
		cfg.pfdStShow = cfg.pfdStShow || 'FTPH';
		// Which of W, R, Q go on equipment labels ('-' = none of them)
		cfg.pfdEqShow = cfg.pfdEqShow || 'WRQ';
		cfg.pfdEqHideZero = (cfg.pfdEqHideZero == '0') ? '0' : '1';
		cfg.pfdEqLayout = (cfg.pfdEqLayout == 'line') ? 'line' : 'stack';

		return cfg;
	}

	function setCfg(values)
	{
		model.beginUpdate();

		try
		{
			setAttrs(model.root, values);
		}
		finally
		{
			model.endUpdate();
		}
	}

	function isLinked() { return getCfg().pfdTableFile != ''; }
	function isEqLinked(cfg) { cfg = cfg || getCfg(); return cfg.pfdTableFile != '' && cfg.pfdEqFile != ''; }

	// ---------------------------------------------------------------------------------
	// Equipment energy terms. With stream enthalpies H taken relative to the reference
	// temperature, each unit can carry three more terms (all in the page's energy unit):
	//   W  power: electrical power supplied, + into the unit
	//   R  reaction heat: heat released by reactions at the reference temperature, + exothermic
	//   Q  heat duty: heat crossing the boundary without a drawn stream, + into the unit
	// The plugin only shows these; it never adds them up.
	// ---------------------------------------------------------------------------------

	var ENERGY = [
		{key: 'W', attr: 'power', name: 'Power', col: 'pfdEqPowerCol', signed: false},
		{key: 'R', attr: 'reactionHeat', name: 'Reaction heat', col: 'pfdEqRxnCol', signed: true},
		{key: 'Q', attr: 'heatDuty', name: 'Heat duty', col: 'pfdEqDutyCol', signed: true}
	];
	var LABEL_MODES = [['page', 'Page setting'], ['nonzero', 'Show all non-zero'], ['all', 'Show all, including zero'], ['none', 'Hide: tag only']];

	function tipText(key, cfg)
	{
		cfg = cfg || getCfg();
		var t = cfg.pfdHRef + ' °C';

		return {
			W: ['Power, W', 'Electrical power supplied to the unit: motors, fans, induction coils, resistance heaters.',
				'Positive = into the unit'],
			R: ['Reaction heat, R', 'Heat released by reactions inside the unit, at the reference temperature (' + t + '): ' +
				'combustion, oxidation, decomposition. Leave at 0 if your stream enthalpies include heats of formation.',
				'Positive = exothermic, negative = endothermic'],
			Q: ['Heat duty, Q', 'Heat that crosses the unit boundary without a drawn stream: wall and door losses, ' +
				'cooling or heating that isn’t drawn as a stream.', 'Positive = into the unit, negative = out of the unit'],
			H: ['Enthalpy, H', 'Stream enthalpy relative to the reference temperature (' + t + ').', '']
		}[key];
	}

	// Which energy terms this unit shows, from its own choice or the page setting
	function labelKeys(cell, cfg)
	{
		var mode = attr(cell, 'energyLabel') || 'page';

		return ENERGY.filter(function(e)
		{
			var v = num(attr(cell, e.attr));

			if (mode == 'none') return false;
			if (mode == 'all') return true;
			if (mode == 'nonzero') return v != null && v != 0;

			return cfg.pfdEqShow.indexOf(e.key) >= 0 && v != null && !(cfg.pfdEqHideZero == '1' && v == 0);
		});
	}

	// ---------------------------------------------------------------------------------
	// Labels: computed from attributes and written as real label text
	// ---------------------------------------------------------------------------------

	var MARKER_BASE = 'rhombus;html=1;whiteSpace=nowrap;fontSize=11;fontStyle=1;fontFamily=Helvetica;connectable=0;' +
		'resizable=0;rotatable=0;editable=0;deletable=0;cloneable=0;pfdMarker=1;';
	var MARKER_STYLE = {
		manual: MARKER_BASE + 'fillColor=#ffffff;strokeColor=' + INK + ';fontColor=' + INK + ';',
		linked: MARKER_BASE + 'fillColor=#E2EAFA;strokeColor=#1F56C3;fontColor=#1A4AA8;',
		missing: MARKER_BASE + 'fillColor=#FCEFD7;strokeColor=#9A5A00;fontColor=#7A4700;dashed=1;dashPattern=3 2;'
	};

	function streamStatus(edge)
	{
		var s = attr(edge, 'tableStatus');

		return (s == 'linked' || s == 'missing') ? s : 'manual';
	}

	function streamLabel(edge, mode, cfg)
	{
		if (mode == 'number')
		{
			return '';
		}

		cfg = cfg || getCfg();
		var lines = [];

		if (attr(edge, 'kind') == 'energy')
		{
			var d = showQ('energy', num(attr(edge, 'duty')), cfg);

			if (d != null)
			{
				lines.push(d + ' ' + cfg.pfdHUnit);
			}
		}
		else
		{
			var show = streamLabelKeys(edge, cfg);
			var f = showQ('flow', num(attr(edge, 'massFlow')), cfg), t = showQ('temp', num(attr(edge, 'temperature')), cfg);
			var p = showQ('pressure', num(attr(edge, 'pressure')), cfg), h = showQ('energy', num(attr(edge, 'enthalpy')), cfg);
			var extra = extraValsOf(edge);

			show.forEach(function(k)
			{
				if (k == 'F' && f != null) lines.push(f + ' ' + cfg.pfdUFlow);
				else if (k == 'T' && t != null) lines.push(t + ' ' + cfg.pfdUTemp);
				else if (k == 'P' && p != null) lines.push(p + ' ' + cfg.pfdUPress + (attr(edge, 'pressureBasis') == 'g' ? '(g)' : ''));
				else if (k == 'H' && h != null) lines.push('H: ' + h + ' ' + cfg.pfdHUnit);
				else if (k.indexOf('x:') == 0)
				{
					var col = k.substring(2), v = extra[col];

					if (v != null && String(v).trim() != '')
					{
						var name = col.replace(/\s*[\(\[][^\(\)\[\]]*(?:\([^\)]*\))?[^\(\)\[\]]*[\)\]]\s*$/, '').trim() || col, u = headerUnitText(col);
						lines.push(esc(name) + ': ' + esc(typeof v === 'number' ? showNum(v) : String(v).trim()) + (u ? ' ' + esc(u) : ''));
					}
				}
			});
		}

		return lines.join('<br>');
	}

	// ---------------------------------------------------------------------------------
	// Units. Values are stored on the cells in fixed units (kg/h, °C, kPa, kW) and shown
	// in the page's chosen units. Spreadsheet columns say their unit in the header, e.g.
	// "Mass flow (t/h)", and are converted on sync. Only unit changes are made: nothing
	// that needs a density, molar mass or other property of the material.
	// ---------------------------------------------------------------------------------

	var QTY = {
		flow: {name: 'Mass flow', base: 'kg/h', cfg: 'pfdUFlow', dec: 'pfdDecFlow', display: ['kg/h', 't/h', 'kg/s', 't/d'],
			units: {'kg/h': 1, 'kg/s': 3600, 'kg/min': 60, 'kg/d': 1 / 24, 'g/s': 3.6, 'g/h': 0.001, 't/h': 1000, 'tonne/h': 1000,
				'tonnes/h': 1000, 'tph': 1000, 'mt/h': 1000, 't/d': 1000 / 24, 'tpd': 1000 / 24, 'tonne/d': 1000 / 24,
				'lb/h': 0.45359237, 'lb/s': 1632.931, 'lb/min': 27.2155422}},
		temp: {name: 'Temperature', base: '°C', cfg: 'pfdUTemp', dec: 'pfdDecTemp', display: ['°C', 'K'],
			// [scale, offset]: °C = value * scale + offset
			affine: {'°c': [1, 0], 'c': [1, 0], 'degc': [1, 0], 'celsius': [1, 0], 'k': [1, -273.15], 'kelvin': [1, -273.15],
				'°f': [5 / 9, -160 / 9], 'f': [5 / 9, -160 / 9], 'degf': [5 / 9, -160 / 9]}},
		pressure: {name: 'Pressure', base: 'kPa', cfg: 'pfdUPress', dec: 'pfdDecPress', display: ['kPa', 'bar', 'atm', 'MPa', 'psi'],
			units: {'kpa': 1, 'pa': 0.001, 'mpa': 1000, 'bar': 100, 'mbar': 0.1, 'atm': 101.325, 'psi': 6.89475729,
				'mmhg': 0.133322368, 'torr': 0.133322368}},
		energy: {name: 'Energy', base: 'kW', cfg: 'pfdHUnit', dec: 'pfdDecEnergy', display: ['kW', 'MW', 'MJ/h', 'kJ/h', 'GJ/h'],
			units: {'kw': 1, 'w': 0.001, 'mw': 1000, 'gw': 1e6, 'kj/s': 1, 'j/s': 0.001, 'mj/s': 1000, 'kj/h': 1 / 3600, 'mj/h': 1 / 3.6,
				'gj/h': 1000 / 3.6, 'kj/min': 1 / 60, 'kcal/h': 0.001163, 'btu/h': 0.00029307107, 'mmbtu/h': 293.07107, 'hp': 0.745699872}}
	};

	// Units that are recognised but can't be converted without a property of the material
	var NO_CONVERT = [
		[/mol/, 'is a molar flow; converting it needs a molar mass, which belongs in your spreadsheet'],
		[/nm3|sm3|m3|m³|^m?l\/|scf|cfm|gpm/, 'is a volume flow; converting it needs a density, which belongs in your spreadsheet'],
		[/\/(y|yr|a|year)$|tpa/, 'is per year; converting it needs the operating hours, which belong in your spreadsheet'],
		[/\/kg|\/t$|\/tonne/, 'is per unit mass; multiply by the flow in your spreadsheet']
	];

	function unitKey(u)
	{
		return String(u || '').replace(/\s+/g, '').replace(/[º˚]/g, '°').replace(/³/g, '3').toLowerCase()
			.replace(/hr$/, 'h').replace(/sec$/, 's').replace(/^o(?=[cf]$)/, '°').replace(/^deg(?=[cf]$)/, '°');
	}

	// The unit text in a column header: "Mass flow (t/h)", "Pressure [bar g]", "Temperature, K"
	function headerUnitText(header)
	{
		var h = String(header || '').trim();
		var m = /[\(\[]([^\(\)\[\]]*(?:\([^\)]*\))?[^\(\)\[\]]*)[\)\]]\s*$/.exec(h) || /,\s*([^,]+)$/.exec(h);

		return (m != null) ? m[1].trim() : '';
	}

	// How a column's values convert to the stored unit.
	// {ok, scale, offset, gauge, unit, text} or {ok: false, missing|why, text}
	function columnUnit(qty, header, cfg)
	{
		var Q = QTY[qty], raw = headerUnitText(header), k = unitKey(raw), disp = cfg[Q.cfg];

		if (raw == '')
		{
			var d = columnUnit(qty, Q.name + ' (' + disp + ')', cfg);
			d.missing = true;
			d.text = 'No unit in the header, so read as ' + disp + ' (this page’s unit). Add the unit to the header to be sure.';

			return d;
		}

		if (Q.affine != null && Q.affine[k] != null)
		{
			var a = Q.affine[k];

			return {ok: true, scale: a[0], offset: a[1], unit: raw, text: raw + (a[0] == 1 && a[1] == 0 ? '' : ' → °C')};
		}

		if (Q.units != null)
		{
			var gauge = false, base = k;

			// Pressure basis: kPa(g), barg, psig are gauge; kPa(a), bara, psia, "abs" are absolute
			if (qty == 'pressure' && Q.units[k] == null)
			{
				var g = /^(.*?)(\(g\)|,g|gauge|g)$/.exec(k), ab = /^(.*?)(\(a\)|,a|absolute|abs|a)$/.exec(k);

				if (g != null && Q.units[g[1]] != null) { base = g[1]; gauge = true; }
				else if (ab != null && Q.units[ab[1]] != null) { base = ab[1]; }
			}

			var f = Q.units[base];

			if (f != null)
			{
				return {ok: true, scale: f, offset: 0, gauge: gauge, unit: raw,
					text: raw + (f == 1 ? '' : ' → ' + Q.base + ' (×' + +f.toPrecision(6) + ')') + (gauge ? ', gauge' : '')};
			}
		}

		for (var i = 0; i < NO_CONVERT.length; i++)
		{
			if (NO_CONVERT[i][0].test(k))
			{
				return {ok: false, why: true, text: raw + ' ' + NO_CONVERT[i][1] + '. This column isn’t read.'};
			}
		}

		return {ok: false, text: 'Unit “' + raw + '” isn’t recognised as a ' + Q.name.toLowerCase() + ' unit. This column isn’t read.'};
	}

	// Stored value from a cell in a column of the given unit
	function toBase(v, cu)
	{
		return (v == null || cu == null || !cu.ok) ? null : v * cu.scale + cu.offset;
	}

	// Stored value to the page's unit for this quantity
	function toDisplay(qty, v, cfg)
	{
		if (v == null) return null;

		var Q = QTY[qty], u = unitKey(cfg[Q.cfg]);

		if (Q.affine != null)
		{
			var a = Q.affine[u] || [1, 0];

			return (v - a[1]) / a[0];
		}

		return v / (Q.units[u] || 1);
	}

	function fromDisplay(qty, v, cfg)
	{
		if (v == null) return null;

		var Q = QTY[qty], u = unitKey(cfg[Q.cfg]);

		if (Q.affine != null)
		{
			var a = Q.affine[u] || [1, 0];

			return v * a[0] + a[1];
		}

		return v * (Q.units[u] || 1);
	}

	// Formats a stored value in the page's unit with the page's decimals for that quantity
	function showQ(qty, v, cfg, isSigned)
	{
		var d = toDisplay(qty, v, cfg);

		if (d == null || isNaN(d)) return null;

		var dec = cfg[QTY[qty].dec];
		// Auto keeps about three significant figures (1.35 bar, 0.18 t/h, 25.3 °C) and no decimals from 100 up
		var auto = (d == 0) ? 0 : Math.min(6, Math.max(0, 2 - Math.floor(Math.log10(Math.abs(d)))));
		var s = (dec === 'auto' || dec === '' || dec == null) ? d.toLocaleString('en-US', {maximumFractionDigits: auto}) :
			d.toLocaleString('en-US', {minimumFractionDigits: +dec, maximumFractionDigits: +dec});

		return (isSigned && d > 0) ? '+' + s : s;
	}

	// For an input box: the stored value in the page's unit, unformatted
	function inputQ(qty, v, cfg)
	{
		var d = toDisplay(qty, num(v), cfg);

		return (d == null) ? '' : String(+d.toPrecision(10));
	}


	// Equipment labels: the tag (a placeholder, so it reads without the plugin) and the
	// energy terms chosen for this unit, e.g. "W 22 kW / R +2,480 kW / Q −410 kW"
	function equipmentLabel(cell, mode, cfg)
	{
		cfg = cfg || getCfg();
		var keys = (mode == 'number') ? [] : labelKeys(cell, cfg);

		if (!keys.length)
		{
			return '%tag%';
		}

		var parts = keys.map(function(e)
		{
			return '<b>' + e.key + '</b> ' + (showQ('energy', num(attr(cell, e.attr)), cfg, e.signed) || '0');
		});
		var text = (cfg.pfdEqLayout == 'line') ? parts.join(' · ') + ' ' + cfg.pfdHUnit :
			parts.map(function(p) { return p + ' ' + cfg.pfdHUnit; }).join('<br>');

		return '%tag%<br><span style="font-weight:normal;font-size:11px;">' + text + '</span>';
	}

	function getMarker(edge)
	{
		for (var i = 0; i < model.getChildCount(edge); i++)
		{
			var c = model.getChildAt(edge, i);

			if (role(c) == 'marker')
			{
				return c;
			}
		}

		return null;
	}

	function createMarker(edge)
	{
		var geo = new mxGeometry(0, 0, 30, 30);
		geo.relative = true;
		geo.offset = new mxPoint(-15, -15);
		var marker = new mxCell(makeObj({label: '%stream%', placeholders: '1', pfd: 'marker'}), geo, MARKER_STYLE.manual);
		marker.vertex = true;
		model.add(edge, marker);

		return marker;
	}

	// Brings every stream's label text and marker colour in line with its attributes.
	// Runs inside the current transaction (see the endUpdate hook below), so a single
	// undo reverts both the data change and the label it produced.
	function refreshStreams()
	{
		var cfg = getCfg(), mode = cfg.pfdLabels;
		var streams = allStreams();

		repairStyles(streams);
		migrateUnits(cfg);

		// Off-page connectors show which way their stream runs and the current name of their page
		allCells(isOffpage).forEach(function(c)
		{
			var pg = pageById(attr(c, 'pfdPage')), a = {};
			var name = (pg != null) ? pageName(pg) : (attr(c, 'pfdPage') ? '(page deleted)' : '(choose a page)');
			var label = boundaryLabel('offpage', offpageCaption(c));

			if (attr(c, 'name') != name) a.name = name;
			if (attr(c, 'label') != label) a.label = label;
			if (Object.keys(a).length) setAttrs(c, a);
		});

		allEquipment().forEach(function(c)
		{
			var label = equipmentLabel(c, mode, cfg);

			if (attr(c, 'label') != label)
			{
				setAttrs(c, {label: label});
			}
		});

		for (var i = 0; i < streams.length; i++)
		{
			var e = streams[i];
			var label = streamLabel(e, mode, cfg);

			if (attr(e, 'label') != label)
			{
				setAttrs(e, {label: label});

				var geo = e.geometry;

				if (geo != null && geo.offset != null && geo.offset.x == 0 && geo.offset.y < 0 && geo.offset.y != aboveOffset(e))
				{
					geo = geo.clone();
					geo.offset = new mxPoint(0, aboveOffset(e));
					model.setGeometry(e, geo);
				}
			}

			var marker = getMarker(e) || createMarker(e);
			var style = MARKER_STYLE[streamStatus(e)];

			if (marker.style != style)
			{
				model.setStyle(marker, style);
			}
		}
	}

	// Fixes styles written by older versions: 0.7.0–0.8.0 wrote a broken colour into energy
	// streams and utility boundaries, and older energy streams and utility boundaries were dashed.
	// Symbols and boundaries placed before 0.16.0 have images without dark colours and get the current ones.
	function repairStyles(streams)
	{
		allCells(function(c) { return model.isVertex(c) && (isEquipment(c) || role(c) == 'boundary'); }).forEach(function(c)
		{
			var st = c.style || '', m = /(?:^|;)image=data:image\/svg\+xml,([^;]*)/.exec(st), svg = '';
			var type = (/(?:^|;)pfdType=([^;]+)/.exec(st) || [])[1], T = TYPES[type];

			try { svg = (m != null) ? atob(m[1]) : ''; } catch (err) { return; }

			if (svg == '' || svg.indexOf(DARK_SCHEME) >= 0 || st.indexOf('pfdThumb=1') >= 0)
			{
				return;
			}

			var img = isEquipment(c) ? ((T != null && T.img == null && T.stencil == null) ? typeImage(type) : null) :
				(BOUNDS[attr(c, 'btype')] != null ? styleImage(flagSvg(attr(c, 'btype'))) : null);

			if (img != null)
			{
				model.setStyle(c, mxUtils.setStyle(st, 'image', img));
			}
		});

		// Energy streams were dashed and coloured before 0.10.0; every stream is now a plain solid line
		streams.forEach(function(e)
		{
			var st = e.style || '';

			if (/(^|;)dashed=1/.test(st) || st.indexOf('[object Object]') >= 0)
			{
				model.setStyle(e, st.replace(/(^|;)dashed=1(?=;|$)/, '$1dashed=0').replace(/(^|;)dashPattern=[^;]*;?/, '$1')
					.replace(/(^|;)fontColor=[^;]*;?/, '$1').replace(/(^|;)strokeColor=[^;]*/, '$1strokeColor=' + INK));
			}
		});

		allCells(function(c) { return model.isVertex(c) && role(c) == 'boundary' && attr(c, 'btype') == 'utility'; }).forEach(function(c)
		{
			var st = c.style || '', m = /image=data:image\/svg\+xml,([^;]*)/.exec(st), svg = '';

			try { svg = (m != null) ? atob(m[1]) : ''; } catch (err) { return; }

			if (svg.indexOf('stroke-dasharray') >= 0 || svg.indexOf('object Object') >= 0)
			{
				model.setStyle(c, st.replace(m[0], 'image=' + styleImage(flagSvg('utility'))));
			}
		});
	}

	// Before 0.11.0 the energy unit was only a label: values were kept in whatever unit the
	// page showed. They are now kept in kW, so pages that showed MJ/h or kJ/h are converted once.
	function migrateUnits(cfg)
	{
		var old = attr(model.root, 'pfdHUnit');

		if (cfg.pfdUnitsV == '2' || (old != 'MJ/h' && old != 'kJ/h'))
		{
			return;
		}

		var f = QTY.energy.units[unitKey(old)];
		var conv = function(cell, a) { var v = num(attr(cell, a)); if (v != null) setAttrs(cell, (function(o) { o[a] = v * f; return o; })({})); };

		allStreams().forEach(function(e) { conv(e, 'enthalpy'); });
		allEquipment().forEach(function(c) { ENERGY.forEach(function(e) { conv(c, e.attr); }); });
		setAttrs(model.root, {pfdUnitsV: '2'});
		cfg.pfdUnitsV = '2';
	}

	var refreshing = false;
	var modelEndUpdate = model.endUpdate;

	model.endUpdate = function()
	{
		if (this.updateLevel == 1 && this.currentEdit != null)
		{
			swapThumbs(this.currentEdit);
			resolveClashes(this.currentEdit);
		}

		if (this.updateLevel == 1 && !refreshing && this.currentEdit != null && touchesValues(this.currentEdit))
		{
			refreshing = true;

			try
			{
				refreshStreams();
			}
			catch (e)
			{
				if (window.console != null)
				{
					console.error('PFD Tools: label refresh failed', e);
				}
			}
			finally
			{
				refreshing = false;
			}
		}

		modelEndUpdate.apply(this, arguments);
	};

	// Symbols dropped from the palette (or used to restyle a shape) carry the palette's heavy-line image:
	// give them the normal one
	function swapThumbs(edit)
	{
		for (var i = 0; i < edit.changes.length; i++)
		{
			var ch = edit.changes[i], cell = (ch instanceof mxChildChange && ch.parent != null) ? ch.child :
				(ch instanceof mxStyleChange) ? ch.cell : null;
			var style = (cell != null) ? model.getStyle(cell) || '' : '';

			if (style.indexOf('pfdThumb=1') >= 0)
			{
				var type = attr(cell, 'pfdType') || (/(?:^|;)pfdType=([^;]+)/.exec(style) || [])[1];

				style = mxUtils.setStyle(style, 'pfdThumb', null);
				model.setStyle(cell, TYPES[type] != null ? mxUtils.setStyle(style, 'image', typeImage(type)) : style);
			}
		}
	}

	// Two people co-editing (draw.io real-time collaboration) can add a unit or stream at the same moment
	// and both get the next free tag or number. When an edit adds one that clashes with another on the
	// page, the cell whose id sorts first keeps it and the other is renumbered. Every copy of the file
	// applies this rule to the same merged diagram, so they all make the same change.
	function resolveClashes(edit)
	{
		var added = [];

		for (var i = 0; i < edit.changes.length; i++)
		{
			var ch = edit.changes[i];

			// Including units and streams inside an added group
			if (ch instanceof mxChildChange && ch.parent != null)
			{
				model.filterDescendants(function(c) { return (isEquipment(c) || isStream(c)) && added.indexOf(c) < 0; }, ch.child)
					.forEach(function(c) { added.push(c); });
			}
		}

		if (added.length == 0)
		{
			return;
		}

		function key(c) { return isStream(c) ? 's:' + keyNorm(attr(c, 'stream')) : 'e:' + attr(c, 'tag').trim().toUpperCase(); }

		var groups = {};

		allCells(function(c) { return isEquipment(c) || isStream(c); }).forEach(function(c)
		{
			var k = key(c);

			if (k != 's:' && k != 'e:')
			{
				(groups[k] = groups[k] || []).push(c);
			}
		});

		var losers = [];

		added.forEach(function(c)
		{
			var g = groups[key(c)];

			if (g != null && g.length > 1)
			{
				g.sort(function(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
				g.slice(1).forEach(function(l) { if (losers.indexOf(l) < 0) losers.push(l); });
			}
		});

		losers.sort(function(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }).forEach(function(c)
		{
			if (isStream(c)) renumber(c); else retag(c);
		});
	}

	function touchesValues(edit)
	{
		for (var i = 0; i < edit.changes.length; i++)
		{
			var c = edit.changes[i];

			if (c instanceof mxValueChange || c instanceof mxChildChange || c instanceof mxRootChange || c instanceof mxTerminalChange ||
				(typeof mxCellAttributeChange !== 'undefined' && c instanceof mxCellAttributeChange))
			{
				return true;
			}
		}

		return false;
	}

	// ---------------------------------------------------------------------------------
	// Creating cells
	// ---------------------------------------------------------------------------------

	// thumb: the palette's version (see symbolSvg), marked pfdThumb so a dropped copy gets the normal image
	function equipmentStyle(type, thumb)
	{
		var T = TYPES[type];

		if (T != null && T.stencil != null)
		{
			return 'shape=' + T.stencil + ';html=1;pointerEvents=1;outlineConnect=0;dashed=0;strokeWidth=1.5;' +
				'fillColor=#ffffff;strokeColor=' + INK + ';verticalLabelPosition=top;verticalAlign=bottom;labelPosition=center;' +
				'align=left;spacingBottom=2;fontStyle=1;fontSize=13;pfdType=' + type + ';';
		}

		thumb = thumb && TYPES[type] != null && TYPES[type].img == null;

		return 'shape=image;html=1;image=' + typeImage(type, false, thumb) + ';imageAspect=0;verticalLabelPosition=top;' +
			'verticalAlign=bottom;labelPosition=center;align=left;spacingBottom=2;fontStyle=1;fontSize=13;' +
			'pfdType=' + type + ';' + (thumb ? 'pfdThumb=1;' : '');
	}

	function boundaryStyle(btype)
	{
		if (btype == 'junction')
		{
			return 'ellipse;html=1;aspect=fixed;fillColor=' + INK + ';strokeColor=' + INK + ';resizable=0;rotatable=0;noLabel=1;' +
				'perimeter=ellipsePerimeter;';
		}

		return 'shape=image;html=1;image=' + styleImage(flagSvg(btype)) + ';imageAspect=0;align=left;spacingLeft=9;' +
			'verticalAlign=middle;fontSize=12;whiteSpace=nowrap;';
	}

	// caption: for an off-page connector, which way its stream runs (see offpageCaption)
	function boundaryLabel(btype, caption)
	{
		if (btype == 'junction')
		{
			return '';
		}

		return '<span style="font-size:8px;letter-spacing:1px;color:#5b6876;">' + (caption || BOUND_CAPTION[btype]) +
			'</span><br><b>%name%</b>';
	}

	// "TO" when its stream leaves this page here, "FROM" when it arrives
	function offpageCaption(cell)
	{
		var streams = allStreams();

		if (streams.some(function(e) { return e.target === cell; })) return 'TO PAGE';
		if (streams.some(function(e) { return e.source === cell; })) return 'FROM PAGE';

		return BOUND_CAPTION.offpage;
	}

	// J1, J2… across all pages, so a junction can be named in From and To columns
	function nextJunctionName(exclude)
	{
		var all = allCells(isJunction).concat(otherPages(isJunction).map(function(o) { return o.cell; }));
		var m = 0;

		all.forEach(function(c) { var r = /^J(\d+)$/.exec(attr(c, 'name')); if (c !== exclude && r) m = Math.max(m, parseInt(r[1], 10)); });

		return 'J' + (m + 1);
	}

	// energy: {W, R, Q} numbers or null
	function equipmentValue(type, tag, name, area, energy)
	{
		var a = {label: '%tag%', placeholders: '1', pfd: 'equipment', pfdType: type, tag: tag, name: name, area: area};

		ENERGY.forEach(function(e)
		{
			a[e.attr] = (energy != null && energy[e.key] != null) ? energy[e.key] : null;
		});

		var obj = makeObj(a);
		obj.setAttribute('label', equipmentLabel({value: obj}, getCfg().pfdLabels));

		return obj;
	}

	// page: for an off-page connector, the page its stream continues on
	function boundaryValue(btype, name, page)
	{
		if (btype == 'junction')
		{
			name = nextJunctionName();
		}
		else if (btype == 'offpage')
		{
			name = (page != null) ? pageName(page) : '(choose a page)';
		}

		return makeObj({label: boundaryLabel(btype), placeholders: '1', pfd: 'boundary', btype: btype, name: name,
			pfdPage: (btype == 'offpage' && page != null) ? page.getId() : null});
	}

	var insertCount = 0;

	function insertNode(value, style, w, h, at)
	{
		var pt = (at != null) ? new mxPoint(at.x - w / 2, at.y - h / 2) : graph.getCenterInsertPoint(new mxRectangle(0, 0, w, h));
		var off = (at != null) ? 0 : (insertCount++ % 6) * graph.gridSize * 2;
		var cell;

		model.beginUpdate();

		try
		{
			cell = graph.insertVertex(graph.getDefaultParent(), null, value, pt.x + off, pt.y + off, w, h, style);

			// A unit whose tag is already in the linked equipment sheet takes its values from there
			if (role(cell) == 'equipment')
			{
				applyEqRowIfLinked(cell);
			}
		}
		finally
		{
			model.endUpdate();
		}

		graph.setSelectionCell(cell);
		graph.scrollCellToVisible(cell);

		return cell;
	}

	// Every stream is a solid line. Energy is carried by stream enthalpies and each unit's
	// W, R and Q, not by separate dashed energy streams.
	function streamStyle()
	{
		return 'edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=block;' +
			'endFill=1;endSize=7;strokeWidth=1.6;fontSize=11;labelBackgroundColor=default;pfdStream=1;strokeColor=' + INK + ';';
	}

	// How far above the line a label's centre sits so its last line clears the number diamond
	// Extra stream-table columns read for labels (headers, in order), stored on the page as JSON
	function extraCols(cfg)
	{
		var v = (cfg || getCfg()).pfdExtraCols;

		if (Array.isArray(v)) return v;

		try { var a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
	}

	// Values of the extra columns for one stream, as last synced: {header: value}
	function extraValsOf(edge)
	{
		try { return JSON.parse(attr(edge, 'extraVals') || '{}') || {}; } catch (e) { return {}; }
	}

	// Every label line a stream can have: F, T, P, H, then x:<header> for each extra column
	function allLabelKeys(cfg)
	{
		return ['F', 'T', 'P', 'H'].concat(extraCols(cfg).map(function(c) { return 'x:' + c; }));
	}

	// The lines this stream shows: its own choice if it has one, else the page's
	function streamLabelKeys(edge, cfg)
	{
		var own = attr(edge, 'labelKeys');

		if (own)
		{
			try
			{
				var a = JSON.parse(own);

				if (Array.isArray(a))
				{
					var known = allLabelKeys(cfg);

					return known.filter(function(k) { return a.indexOf(k) >= 0; });
				}
			}
			catch (e) { /* fall back to the page */ }
		}

		return ['F', 'T', 'P', 'H'].filter(function(k) { return cfg.pfdStShow.indexOf(k) >= 0; })
			.concat(extraCols(cfg).map(function(c) { return 'x:' + c; }));
	}

	// A number from an extra column, about three significant figures
	function showNum(v)
	{
		var dec = (v == 0) ? 0 : Math.min(6, Math.max(0, 2 - Math.floor(Math.log10(Math.abs(v)))));

		return v.toLocaleString('en-US', {maximumFractionDigits: dec});
	}

	function aboveOffset(edge)
	{
		var lines = (edge != null) ? Math.max(1, (attr(edge, 'label') || '').split('<br>').length) : 2;

		return -Math.round(19 + 6.5 * lines);
	}

	// Values go above a horizontal stream segment and to the right of a vertical one. Uses the
	// routed path where the view has one, else the relative position of the two ends.
	function labelOffset(src, tgt, edge)
	{
		var state = (edge != null) ? graph.view.getState(edge, true) : null;

		if (state != null)
		{
			graph.view.validate();
			var pts = state.absolutePoints;

			if (pts != null && pts.length > 1 && pts[0] != null)
			{
				// Find the segment that holds the path's midpoint, where the label sits
				var total = 0, i, lens = [];

				for (i = 1; i < pts.length; i++)
				{
					lens.push(Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y));
					total += lens[i - 1];
				}

				for (i = 0, total /= 2; i < lens.length - 1 && total > lens[i]; i++)
				{
					total -= lens[i];
				}

				// A tiny jog (e.g. between two near-aligned ports) says nothing; use the longest segment then
				if (lens[i] < 10)
				{
					i = lens.indexOf(Math.max.apply(null, lens));
				}

				var vertical = Math.abs(pts[i + 1].x - pts[i].x) < Math.abs(pts[i + 1].y - pts[i].y);

				return vertical ? new mxPoint(52, 0) : new mxPoint(0, aboveOffset(edge));
			}
		}

		var a = graph.getCellGeometry(src), b = graph.getCellGeometry(tgt);

		if (a == null || b == null)
		{
			return new mxPoint(0, -30);
		}

		var dx = (b.x + b.width / 2) - (a.x + a.width / 2), dy = (b.y + b.height / 2) - (a.y + a.height / 2);

		return (Math.abs(dx) >= Math.abs(dy)) ? new mxPoint(0, aboveOffset(edge)) : new mxPoint(52, 0);
	}

	function streamAttrs(d)
	{
		return {
			pfd: 'stream', stream: d.num, kind: d.kind, description: d.desc, phase: (d.kind == 'energy') ? '' : d.phase,
			massFlow: (d.flow != null) ? d.flow : '', temperature: (d.temp != null) ? d.temp : '',
			pressure: (d.kind != 'energy' && d.pressure != null) ? d.pressure : '', pressureBasis: (d.gauge && d.pressure != null) ? 'g' : null,
			labelKeys: (d.labelKeys != null) ? JSON.stringify(d.labelKeys) : null,
			duty: (d.duty != null) ? d.duty : '', enthalpy: (d.kind != 'energy' && d.enthalpy != null) ? d.enthalpy : ''
		};
	}

	function insertStream(d)
	{
		var edge;

		model.beginUpdate();

		try
		{
			var obj = makeObj(streamAttrs(d));
			obj.setAttribute('label', '');
			edge = graph.insertEdge(graph.getDefaultParent(), null, obj, d.from, d.to, streamStyle());
			var geo = edge.geometry.clone();
			geo.offset = labelOffset(d.from, d.to, edge);
			model.setGeometry(edge, geo);
			createMarker(edge);

			if (isLinked() && lastTable != null)
			{
				applyRowToStream(edge, lastTable, getCfg());
			}
		}
		finally
		{
			model.endUpdate();
		}

		graph.setSelectionCell(edge);

		return edge;
	}

	// ---------------------------------------------------------------------------------
	// Pasted and dropped cells: new tags for copies, new numbers for duplicate streams
	// ---------------------------------------------------------------------------------

	function retag(c)
	{
		var tag = attr(c, 'tag');

		// A copy of a parallel unit (F-201A) becomes the next one (F-201B)
		var par = /^([A-Z]{1,3}-\d{3})([A-Z])$/.exec(tag.toUpperCase()), next = null;

		for (var code = par ? par[2].charCodeAt(0) + 1 : 91; code <= 90 && next == null; code++)
		{
			if (checkTag(par[1] + String.fromCharCode(code), c).level != 'err') next = par[1] + String.fromCharCode(code);
		}

		var T = cellType(attr(c, 'pfdType'));
		var prefix = (T != null) ? T.prefix : ((/^([A-Z]{1,3})-/.exec(tag) || [])[1] || 'X');
		// A copy of a linked unit doesn't have the original's row: drop the copied link, then look the new tag up
		setAttrs(c, {tag: next || genTag(prefix, parseInt(attr(c, 'area'), 10) || DEFAULT_AREA, c), eqStatus: null, eqRow: null});
		applyEqRowIfLinked(c);
	}

	function renumber(c)
	{
		setAttrs(c, {stream: nextStreamNum(attr(c, 'kind')), tableStatus: null, tableRow: null});
	}

	graph.addListener(mxEvent.CELLS_ADDED, function(sender, evt)
	{
		// A pasted or duplicated group (or container) brings its units and streams with it
		var cells = [];
		(evt.getProperty('cells') || []).forEach(function(c) { cells = cells.concat(model.filterDescendants(null, c)); });

		for (var i = 0; i < cells.length; i++)
		{
			var c = cells[i];

			if (model.isVertex(c) && role(c) == 'equipment')
			{
				var tag = attr(c, 'tag');

				if (tag == '' || checkTag(tag, c).level == 'err')
				{
					retag(c);
				}
			}
			else if (isJunction(c) && (attr(c, 'name') == '' || allCells(isJunction).concat(otherPages(isJunction).map(function(o) { return o.cell; }))
				.some(function(j) { return j !== c && attr(j, 'name') == attr(c, 'name'); })))
			{
				setAttrs(c, {name: nextJunctionName(c)});
			}
			else if (isOffpage(c) && pageById(attr(c, 'pfdPage')) == null)
			{
				// Dropped from the palette: point it at the next page, if there is one
				var pages = pageList(), here = pages.indexOf(ui.currentPage);
				var target = pages[here + 1] || pages.filter(function(p) { return p !== ui.currentPage; })[0];

				if (target != null)
				{
					setAttrs(c, {pfdPage: target.getId(), name: pageName(target)});
				}
			}
			else if (isStream(c) && checkNum(attr(c, 'stream'), c).level == 'err')
			{
				renumber(c);
			}
		}
	});

	// ---------------------------------------------------------------------------------
	// UI helpers
	// ---------------------------------------------------------------------------------

	var css = document.createElement('style');
	css.textContent =
		'.pfd-dlg{display:flex;flex-direction:column;height:100%;box-sizing:border-box;font-size:13px;line-height:1.4;text-align:left}' +
		'.pfd-dlg *{box-sizing:border-box}' +
		'.pfd-dlg h2{margin:0;font-size:18px;font-weight:600}' +
		'.pfd-sub{margin:2px 0 10px;opacity:.7}' +
		'.pfd-body{flex:1;overflow:auto;min-height:0;padding:2px 2px 8px}' +
		'.pfd-btns{display:flex;gap:6px;justify-content:flex-end;align-items:center;padding-top:10px;border-top:1px solid rgba(128,128,128,.3)}' +
		'.pfd-btns .pfd-left{margin-right:auto;opacity:.7}' +
		'.pfd-cols{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px}' +
		'.pfd-form{display:grid;gap:9px;align-content:start}' +
		'.pfd-field{display:grid;gap:3px}' +
		'.pfd-field>label,.pfd-lbl{font-weight:600;font-size:12px;opacity:.75}' +
		'.pfd-field input,.pfd-field select{width:100%;padding:5px 7px;font-size:13px;border:1px solid rgba(128,128,128,.5);border-radius:4px;background:transparent;color:inherit}' +
		'.pfd-field select option{color:initial}' +
		'.pfd-mono{font-family:ui-monospace,Menlo,Consolas,monospace}' +
		'.pfd-row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}' +
		'.pfd-msg{font-size:12px}.pfd-msg:empty{display:none}.pfd-err{color:#c0262e}.pfd-warn{color:#9a5a00}.pfd-hint{opacity:.7}' +
		'.pfd-group h3{font-size:12px;font-weight:600;margin:8px 0 5px;opacity:.8;text-align:left}' +
		'.pfd-section{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;text-align:left;margin:14px 0 0;padding-bottom:3px;border-bottom:1px solid rgba(128,128,128,.35)}' +
		'.pfd-section:first-child{margin-top:2px}' +
		'.pfd-pal-head{display:block;width:100%;box-sizing:border-box;padding:8px 6px 3px;font:600 10.5px system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;opacity:.65;text-align:left}' +
		'.pfd-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:6px}' +
		'.pfd-tile{display:grid;justify-items:center;gap:3px;padding:6px 3px;border:1px solid rgba(128,128,128,.4);border-radius:6px;background:transparent;color:inherit;cursor:pointer;font-size:11px;line-height:1.15}' +
		'.pfd-tile:hover{border-color:#2a6cd6}.pfd-tile.pfd-on{border-color:#2a6cd6;box-shadow:0 0 0 1px #2a6cd6;background:rgba(42,108,214,.08)}' +
		'.pfd-tile img,.pfd-tile svg{width:56px;height:40px;object-fit:contain}' +
		'#pfd-eq-search{width:100%;padding:6px 8px;font-size:13px;border:1px solid rgba(128,128,128,.5);border-radius:4px;background:transparent;color:inherit}' +
		'.pfd-preview{display:grid;place-items:center;height:104px;border:1px solid rgba(128,128,128,.4);border-radius:6px;background:#fff}' +
		'.pfd-preview img{max-width:150px;max-height:90px}.pfd-preview svg{width:150px;height:90px}' +
		'.pfd-box{border:1px solid rgba(128,128,128,.4);border-radius:6px;padding:8px 10px;display:grid;gap:6px}' +
		'.pfd-linked{border-color:#1f56c3;background:rgba(31,86,195,.07)}' +
		'.pfd-missing{border-color:#9a5a00;background:rgba(154,90,0,.08)}' +
		'.pfd-ro{display:flex;justify-content:space-between;gap:8px}' +
		'.pfd-chips{display:flex;flex-wrap:wrap;gap:4px}' +
		'.pfd-chip{font:12px ui-monospace,Menlo,Consolas,monospace;padding:1px 7px;border-radius:10px;border:1px solid rgba(128,128,128,.5)}' +
		'.pfd-chip.pfd-w{border-color:#9a5a00;color:#9a5a00}' +
		'.pfd-table{overflow:auto;border:1px solid rgba(128,128,128,.4);border-radius:6px;max-height:190px}' +
		'.pfd-table table{border-collapse:collapse;font-size:12px;width:100%}' +
		'.pfd-table th,.pfd-table td{padding:3px 7px;border-bottom:1px solid rgba(128,128,128,.25);text-align:left;white-space:nowrap}' +
		'.pfd-table .pfd-map{background:rgba(42,108,214,.1)}' +
		'.pfd-steps{display:flex;gap:6px;margin:0 0 10px}.pfd-steps span{font-size:12px;padding:1px 9px;border-radius:10px;border:1px solid rgba(128,128,128,.4);opacity:.7}' +
		'.pfd-steps span.pfd-on{opacity:1;border-color:#2a6cd6;color:#2a6cd6;font-weight:600}' +
		'.pfd-changes{margin:0;padding:0;list-style:none;font:12px ui-monospace,Menlo,Consolas,monospace;display:grid;gap:2px}' +
		'.pfd-changes s{opacity:.6}.pfd-changes b{color:#1f56c3}' +
		'.pfd-tip{display:inline-grid;place-items:center;width:15px;height:15px;margin-left:5px;border-radius:50%;border:1px solid rgba(128,128,128,.7);' +
			'font:600 10px/1 ui-monospace,Menlo,Consolas,monospace;cursor:help;vertical-align:1px;opacity:.85;font-style:normal}' +
		'.pfd-tip:hover,.pfd-tip:focus{border-color:#2a6cd6;color:#2a6cd6;outline:none;opacity:1}' +
		'.pfd-tipbox{position:fixed;z-index:100002;max-width:300px;padding:8px 10px;border-radius:6px;background:#1f2a37;color:#fff;' +
			'font:12.5px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);pointer-events:none;text-align:left}' +
		'.pfd-tipbox b{display:block;margin-bottom:2px}.pfd-tipbox i{display:block;margin-top:5px;font-style:normal;opacity:.85;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px}' +
		'.pfd-energy{border:1px solid rgba(128,128,128,.4);border-radius:6px;padding:6px 10px 10px;margin:0;display:grid;gap:6px}' +
		'.pfd-energy legend{font-weight:600;font-size:12px;padding:0 4px}' +
		'.pfd-erow{display:grid;grid-template-columns:minmax(0,1fr) 120px;align-items:center;gap:8px}' +
		'.pfd-erow label{white-space:nowrap}.pfd-erow label b{display:inline-block;width:16px;font-family:ui-monospace,Menlo,Consolas,monospace}' +
		'.pfd-einput{display:flex;align-items:center;border:1px solid rgba(128,128,128,.5);border-radius:4px}' +
		'.pfd-einput input{flex:1;min-width:0;width:100%;border:0;background:transparent;color:inherit;padding:5px 4px 5px 7px;text-align:right;font:13px ui-monospace,Menlo,Consolas,monospace;outline:none}' +
		'.pfd-einput span{padding-right:7px;font-size:12px;opacity:.7}' +
		'.pfd-einput.pfd-ro-in{background:rgba(128,128,128,.12)}' +
		'.pfd-check{display:flex;align-items:center;gap:6px;cursor:pointer}' +
		'.pfd-ugrid{display:grid;grid-template-columns:minmax(0,1fr) 96px 110px;gap:6px 8px;align-items:center}' +
		'.pfd-ugrid select{padding:4px 6px;font-size:13px;border:1px solid rgba(128,128,128,.5);border-radius:4px;background:transparent;color:inherit}' +
		'.pfd-checks{display:flex;flex-wrap:wrap;gap:4px 14px}' +
		'.pfd-wblist{margin:0;padding-left:18px;display:grid;gap:5px}' +
		'.pfd-conv{margin:0;padding:0;list-style:none;display:grid;gap:4px}.pfd-conv b{display:inline-block;width:18px;font-family:ui-monospace,Menlo,Consolas,monospace}' +
		'.pfd-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:100000;background:#1f2a37;color:#fff;padding:8px 14px;border-radius:6px;font:13px/1.4 system-ui,sans-serif;max-width:min(560px,90vw);box-shadow:0 4px 16px rgba(0,0,0,.25)}' +
		'.pfd-hintbar{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:10;background:#1f2a37;color:#fff;padding:6px 8px 6px 14px;border-radius:16px;font:13px system-ui,sans-serif;display:flex;gap:10px;align-items:center;white-space:nowrap}' +
		'.pfd-hintbar button{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:12px;padding:2px 9px;cursor:pointer}';
	document.head.appendChild(css);

	function el(tag, props, kids)
	{
		var e = document.createElement(tag);

		for (var k in (props || {}))
		{
			var v = props[k];

			if (v == null || v === false)
			{
				continue;
			}

			if (k == 'class') e.className = v;
			else if (k == 'text') e.textContent = v;
			else if (k == 'html') e.innerHTML = v;
			else if (k.substring(0, 2) == 'on') e.addEventListener(k.substring(2), v);
			else if (v === true) e.setAttribute(k, '');
			else e.setAttribute(k, v);
		}

		(kids || []).forEach(function add(c)
		{
			if (Array.isArray(c)) c.forEach(add);
			else if (c != null && c !== false) e.appendChild((typeof c === 'string') ? document.createTextNode(c) : c);
		});

		return e;
	}

	// Like Element.append, but skips null and false (append would add the text "null") and flattens arrays
	function put(parent)
	{
		for (var i = 1; i < arguments.length; i++)
		{
			var c = arguments[i];

			if (Array.isArray(c)) put.apply(null, [parent].concat(c));
			else if (c != null && c !== false) parent.appendChild((typeof c === 'string') ? document.createTextNode(c) : c);
		}
	}

	function esc(s)
	{
		return String((s != null) ? s : '').replace(/[&<>"']/g, function(c)
		{
			return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
		});
	}

	function button(label, fn, primary)
	{
		return el('button', {class: primary ? 'geBtn gePrimaryBtn' : 'geBtn', onclick: fn}, [label]);
	}

	function field(label, input, msg)
	{
		return el('div', {class: 'pfd-field'}, [el('label', {for: input.id}, [label]), input, msg]);
	}

	function select(id, options, current)
	{
		return el('select', {id: id}, options.map(function(o)
		{
			return el('option', {value: o.value, selected: String(o.value) == String(current)}, [o.label]);
		}));
	}

	function setMsg(elt, res)
	{
		elt.className = 'pfd-msg ' + (res.level == 'err' ? 'pfd-err' : res.level == 'warn' ? 'pfd-warn' : '');
		elt.textContent = res.text;
	}

	function showDialog(title, subtitle, body, buttons, w, h)
	{
		var wrap = el('div', {class: 'pfd-dlg'}, [
			el('h2', {}, [title]),
			subtitle ? el('p', {class: 'pfd-sub'}, [subtitle]) : null,
			el('div', {class: 'pfd-body'}, [body]),
			el('div', {class: 'pfd-btns'}, buttons)
		]);

		// Enter in a text box presses the dialog's main button (not in search boxes, number boxes
		// or while an input method is composing)
		wrap.addEventListener('keydown', function(evt)
		{
			var t = evt.target;

			if (evt.key == 'Enter' && !evt.isComposing && !evt.shiftKey && t.tagName == 'INPUT' &&
				!/^(search|number|checkbox|radio|file|button)$/.test(t.type))
			{
				var main = Array.from(wrap.querySelectorAll('.pfd-btns .gePrimaryBtn')).filter(function(b)
				{
					return b.offsetParent != null && !b.disabled;
				}).pop();

				if (main != null)
				{
					evt.preventDefault();
					main.click();
				}
			}
		});

		ui.showDialog(wrap, w, h, true, true);

		var first = wrap.querySelector('[data-focus]') || wrap.querySelector('input,select');

		if (first != null)
		{
			first.focus();
		}

		return wrap;
	}

	var toastTimer = null;

	function toast(msg)
	{
		var t = document.querySelector('.pfd-toast');

		if (t == null)
		{
			t = el('div', {class: 'pfd-toast', role: 'status'});
			document.body.appendChild(t);
		}

		t.textContent = msg;
		t.style.display = '';
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function() { t.style.display = 'none'; }, 5000);
	}

	function flash(cells)
	{
		cells.forEach(function(cell)
		{
			var state = graph.view.getState(cell);

			if (state != null)
			{
				var hl = new mxCellHighlight(graph, '#2a6cd6', 4);
				hl.highlight(state);
				setTimeout(function() { hl.destroy(); }, 2500);
			}
		});
	}

	// --- Sign-convention tooltips: an (i) after a field name, shown on hover, focus or click ---

	function tipIcon(key)
	{
		return el('span', {class: 'pfd-tip', tabindex: '0', 'data-tip': key, role: 'button',
			'aria-label': tipText(key)[0] + ': sign convention'}, ['i']);
	}

	var tipBox = null, tipFor = null;

	function showTip(icon)
	{
		var t = tipText(icon.getAttribute('data-tip'));

		if (tipBox == null)
		{
			tipBox = el('div', {class: 'pfd-tipbox', role: 'tooltip'});
			document.body.appendChild(tipBox);
		}

		tipBox.innerHTML = '<b>' + esc(t[0]) + '</b>' + esc(t[1]) + (t[2] ? '<i>' + esc(t[2]) + '</i>' : '');
		tipBox.style.display = '';
		var r = icon.getBoundingClientRect();
		var x = Math.min(Math.max(8, r.left + r.width / 2 - tipBox.offsetWidth / 2), window.innerWidth - tipBox.offsetWidth - 8);
		var y = r.top - tipBox.offsetHeight - 8;
		tipBox.style.left = x + 'px';
		tipBox.style.top = ((y < 8) ? r.bottom + 8 : y) + 'px';
		tipFor = icon;
	}

	function hideTip()
	{
		if (tipBox != null)
		{
			tipBox.style.display = 'none';
		}

		tipFor = null;
	}

	function tipOf(evt) { return (evt.target != null && evt.target.closest != null) ? evt.target.closest('.pfd-tip') : null; }

	document.addEventListener('mouseover', function(evt)
	{
		var t = tipOf(evt);

		if (t != null) showTip(t);
		else if (tipFor != null && document.activeElement !== tipFor) hideTip();
	});
	document.addEventListener('focusin', function(evt) { var t = tipOf(evt); if (t != null) showTip(t); });
	document.addEventListener('focusout', function(evt) { if (tipOf(evt) != null) hideTip(); });
	document.addEventListener('click', function(evt)
	{
		var t = tipOf(evt);

		if (t != null)
		{
			// Inside a <label>, don't let the click move focus to the input
			evt.preventDefault();
			(tipFor === t) ? hideTip() : showTip(t);
		}
	}, true);

	// The W/R/Q inputs used by the add and edit dialogs. values: {W, R, Q} in kW; shown in the page's unit
	function energyFields(values, readOnly)
	{
		var cfg = getCfg(), unit = cfg.pfdHUnit, inputs = {};
		var rows = ENERGY.map(function(e)
		{
			var inp = el('input', {id: 'pfd-e-' + e.key, inputmode: 'decimal', value: inputQ('energy', values[e.key], cfg), placeholder: '0',
				readonly: !!readOnly, 'aria-label': e.name + ' ' + e.key + ' (' + unit + ')'});
			inputs[e.key] = inp;

			return el('div', {class: 'pfd-erow'}, [
				el('label', {for: inp.id}, [el('b', {}, [e.key]), e.name, tipIcon(e.key)]),
				el('div', {class: 'pfd-einput' + (readOnly ? ' pfd-ro-in' : '')}, [inp, el('span', {}, [unit])])]);
		});

		return {
			elt: el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['Energy (' + unit + ')'])].concat(rows)),
			// {W, R, Q} in kW, or null; bad: names of fields that aren't numbers
			read: function()
			{
				var out = {bad: []};

				ENERGY.forEach(function(e)
				{
					var raw = inputs[e.key].value.replace(/−/g, '-').trim();
					out[e.key] = fromDisplay('energy', num(raw), cfg);

					if (raw != '' && out[e.key] == null) out.bad.push(e.name);
				});

				return out;
			}
		};
	}

	function energyOf(cell)
	{
		var o = {};
		ENERGY.forEach(function(e) { o[e.key] = num(attr(cell, e.attr)); });

		return o;
	}

	function energyAttrs(values)
	{
		var a = {};
		ENERGY.forEach(function(e) { a[e.attr] = (values[e.key] != null) ? values[e.key] : null; });

		return a;
	}

	// ---------------------------------------------------------------------------------
	// Tool 1: Add equipment / edit equipment and boundaries
	// ---------------------------------------------------------------------------------

	// initial: {type} or {bound} to start on, or {replace: cell} to replace that unit's symbol
	function openEquipmentDialog(initial)
	{
		var ctx = {type: 'induction', bound: null, area: DEFAULT_AREA, tag: '', tagDirty: false, name: '', btype: 'feed', energy: {}};
		var replacing = (initial != null && initial.replace != null) ? initial.replace : null;

		if (replacing != null)
		{
			ctx.area = parseInt(attr(replacing, 'area'), 10) || DEFAULT_AREA;
			ctx.type = (TYPES[attr(replacing, 'pfdType')] != null) ? attr(replacing, 'pfdType') : 'induction';
			var oldT = cellType(attr(replacing, 'pfdType'));
			ctx.oldLabel = (oldT != null) ? oldT.label : 'custom symbol';
			// A name left as the symbol's own follows the new symbol; a name the group typed stays
			ctx.rname = attr(replacing, 'name');
			ctx.rnameDefault = (oldT == null || ctx.rname == '' || ctx.rname == oldT.label);
		}
		else if (initial != null && initial.bound != null)
		{
			ctx.bound = initial.bound;
			ctx.btype = initial.bound;
		}
		else
		{
			ctx.type = (initial != null && initial.type != null && TYPES[initial.type] != null) ? initial.type : 'induction';
		}

		function pickType(type)
		{
			var T = TYPES[type];
			ctx.type = type;
			ctx.bound = null;
			// The plant area stays as the student set it; new units start in DEFAULT_AREA
			ctx.tag = genTag(T.prefix, ctx.area);
			ctx.tagDirty = false;
			ctx.name = T.label;
			ctx.rtag = null;
		}

		if (ctx.bound == null)
		{
			pickType(ctx.type);
		}

		var search = el('input', {id: 'pfd-eq-search', type: 'search', placeholder: 'Search symbols, e.g. crusher, pump, TK', autocomplete: 'off'});
		var list = el('div');
		var tiles = el('div', {class: 'pfd-form'}, [search, list]);
		search.addEventListener('input', function() { renderTiles(); });
		var form = el('div', {class: 'pfd-form'});
		var placeBtn = button(replacing ? 'Replace' : 'Add to drawing', function() { if (replacing) replaceUnit(); else place(); }, true);

		function renderTiles()
		{
			var groups = {}, q = search.value.trim().toLowerCase();
			var matches = function(text) { return q == '' || text.toLowerCase().indexOf(q) >= 0; };

			for (var k in TYPES)
			{
				var T = TYPES[k];

				if (matches(T.label + ' ' + T.group + ' ' + T.prefix))
				{
					(groups[T.group] = groups[T.group] || []).push(k);
				}
			}

			list.innerHTML = '';
			var lastSection = null;

			for (var g in groups)
			{
				var section = sectionOf(TYPES[groups[g][0]]);

				if (section != lastSection)
				{
					list.appendChild(el('div', {class: 'pfd-section'}, [section]));
					lastSection = section;
				}

				list.appendChild(el('div', {class: 'pfd-group'}, [el('h3', {}, [g]), el('div', {class: 'pfd-tiles'},
					groups[g].map(function(k)
					{
						return el('button', {class: 'pfd-tile' + ((ctx.bound == null && ctx.type == k) ? ' pfd-on' : ''), type: 'button',
							title: TYPES[k].label + ' (' + TYPES[k].prefix + ')',
							onclick: function() { pickType(k); renderTiles(); renderForm(); }},
							[typeThumb(k), TYPES[k].label]);
					}))]));
			}

			var bkeys = replacing ? [] : Object.keys(BOUNDS).filter(function(k) { return matches('boundary ' + BOUNDS[k]); });

			list.appendChild(el('div', {class: 'pfd-section'}, [replacing ? 'Uploads' : 'Boundaries and uploads']));

			if (bkeys.length > 0) list.appendChild(el('div', {class: 'pfd-group'}, [el('h3', {}, ['Boundaries']), el('div', {class: 'pfd-tiles'},
				bkeys.map(function(k)
				{
					return el('button', {class: 'pfd-tile' + (ctx.bound == k ? ' pfd-on' : ''), type: 'button',
						onclick: function() { ctx.bound = k; ctx.btype = k; ctx.name = ''; renderTiles(); renderForm(); }},
						[el('img', {src: htmlImage(flagSvg(k)), alt: ''}), BOUNDS[k]]);
				}))]));

			list.appendChild(el('div', {class: 'pfd-group'}, [el('h3', {}, ['Your own symbol']), el('div', {class: 'pfd-tiles'},
				[el('button', {class: 'pfd-tile', type: 'button', onclick: uploadSymbol}, [el('b', {style: 'font-size:20px'}, ['+']), 'Upload SVG or PNG'])])]));
		}

		// Replacing: the new symbol, its name and its tag. The unit itself stays, so its streams do too.
		function renderReplaceForm()
		{
			var T = TYPES[ctx.type], cell = replacing, oldTag = attr(cell, 'tag');
			var m = /^([A-Z]{1,3})-(\d{3})(.*)$/.exec(oldTag.toUpperCase());
			var opts = [{value: oldTag, label: 'Keep ' + oldTag}];

			if (m != null && m[1] != T.prefix && checkTag(T.prefix + '-' + m[2] + m[3], cell).level != 'err')
			{
				opts.push({value: T.prefix + '-' + m[2] + m[3], label: T.prefix + '-' + m[2] + m[3] + ' (new letters, same number)'});
			}

			var next = genTag(T.prefix, ctx.area, cell);

			if (!opts.some(function(o) { return o.value == next; }))
			{
				opts.push({value: next, label: next + ' (next free number in area ' + ctx.area + ')'});
			}

			opts.push({value: '', label: 'Type a tag\u2026'});

			if (ctx.rtag == null || (ctx.rtag !== '' && !opts.some(function(o) { return o.value == ctx.rtag; })))
			{
				// Same letters: keep the tag. Otherwise the tag should say what the unit is now.
				ctx.rtag = (m == null || m[1] == T.prefix) ? oldTag : opts[1].value;
			}

			if (ctx.rnameDefault)
			{
				ctx.rname = T.label;
			}

			var tagSel = select('pfd-rtag', opts, ctx.rtag);
			var other = el('input', {id: 'pfd-rtag-other', class: 'pfd-mono', value: ctx.rother || '', placeholder: 'e.g. K-201', autocomplete: 'off'});
			var tagMsg = el('div', {class: 'pfd-msg'});
			var linkMsg = el('div', {class: 'pfd-msg pfd-hint'});
			var nameIn = el('input', {id: 'pfd-rname', value: ctx.rname});

			var check = function()
			{
				var tag = chosenTag();
				other.style.display = (ctx.rtag === '') ? '' : 'none';
				var res = (tag == '') ? {level: 'err', text: 'Enter a tag.'} : checkTag(tag, cell);
				setMsg(tagMsg, res);
				placeBtn.disabled = res.level == 'err';
				linkMsg.textContent = (tag != oldTag && isEqLinked() && attr(cell, 'eqStatus') == 'linked') ?
					'Change ' + oldTag + ' to ' + tag + ' in the equipment table too; until then ' + tag + ' has no row there.' : '';
			};

			tagSel.addEventListener('change', function() { ctx.rtag = tagSel.value; check(); if (ctx.rtag === '') other.focus(); });
			other.addEventListener('input', function() { other.value = other.value.toUpperCase(); ctx.rother = other.value; check(); });
			nameIn.addEventListener('input', function() { ctx.rname = nameIn.value; ctx.rnameDefault = false; });

			put(form,
				el('div', {class: 'pfd-preview'}, [typeThumb(ctx.type)]),
				el('div', {class: 'pfd-msg'}, ['Replacing ', el('b', {}, [oldTag]), ' (' + ctx.oldLabel + ') with ', el('b', {}, [T.label]), '.']),
				field('Name', nameIn),
				field('Equipment tag', tagSel, [other, tagMsg, linkMsg]),
				el('div', {class: 'pfd-msg pfd-hint'}, ['The unit keeps its place, its streams (with their numbers and rows), its plant area ' +
					'and its W, R and Q. Check that W, R and Q still apply to the new equipment.']));
			check();
		}

		function chosenTag()
		{
			return ((ctx.rtag === '') ? (ctx.rother || '') : ctx.rtag).trim().toUpperCase();
		}

		// Swaps the symbol on the same cell, so every stream stays connected to it
		function replaceUnit()
		{
			var T = TYPES[ctx.type], cell = replacing, oldTag = attr(cell, 'tag'), tag = chosenTag();

			if (tag == '' || checkTag(tag, cell).level == 'err')
			{
				return;
			}

			var pos = tagPosOf(cell), old = cell.style || '', style = equipmentStyle(ctx.type);

			// Turned or flipped symbols stay turned or flipped
			['rotation', 'flipH', 'flipV'].forEach(function(k)
			{
				var v = (new RegExp('(?:^|;)' + k + '=([^;]*)')).exec(old);
				if (v != null) style = mxUtils.setStyle(style, k, v[1]);
			});

			model.beginUpdate();

			try
			{
				var geo = cell.geometry.clone(), cx = geo.x + geo.width / 2, cy = geo.y + geo.height / 2;
				geo.width = T.w;
				geo.height = T.h;
				geo.x = cx - T.w / 2;
				geo.y = cy - T.h / 2;
				model.setGeometry(cell, geo);
				model.setStyle(cell, style);
				setTagStyle(cell, pos);
				setAttrs(cell, {pfdType: ctx.type, name: ctx.rname.trim() || T.label, tag: tag,
					eqStatus: (tag == oldTag) ? (attr(cell, 'eqStatus') || null) : null, eqRow: (tag == oldTag) ? (attr(cell, 'eqRow') || null) : null});

				if (tag != oldTag)
				{
					applyEqRowIfLinked(cell);
				}
			}
			finally
			{
				model.endUpdate();
			}

			ui.hideDialog();
			graph.setSelectionCell(cell);
			flash([cell]);
			toast('Replaced ' + oldTag + ' (' + ctx.oldLabel + ') with ' + T.label + (tag != oldTag ? ', now ' + tag : '') + '. Its streams are unchanged.');
		}

		function renderForm()
		{
			form.innerHTML = '';

			if (replacing != null && ctx.bound == null)
			{
				renderReplaceForm();

				return;
			}

			if (ctx.bound != null)
			{
				var typeSel = select('pfd-btype', Object.keys(BOUNDS).map(function(k) { return {value: k, label: BOUNDS[k]}; }), ctx.btype);
				typeSel.addEventListener('change', function() { ctx.btype = typeSel.value; ctx.bound = typeSel.value; renderTiles(); renderForm(); });
				var preview = el('div', {class: 'pfd-preview'}, [el('img', {src: htmlImage(flagSvg(ctx.btype)), alt: ''})]);

				if (ctx.btype == 'junction')
				{
					put(form, preview, field('Type', typeSel), el('div', {class: 'pfd-msg pfd-hint'}, ['A dot where one stream splits into two or more, ' +
						'or several join, without a piece of equipment: a bleed off a recycle, part of a gas stream sent elsewhere. ' +
						'It\u2019s named ' + nextJunctionName() + ' for the From and To columns, and has no tag, energy or row of its own.']));
					placeBtn.disabled = false;

					return;
				}

				if (ctx.btype == 'offpage')
				{
					var pages = pageList().filter(function(p) { return p !== ui.currentPage; });
					ctx.page = (ctx.page != null && pages.indexOf(ctx.page) >= 0) ? ctx.page : pages[0] || null;
					var pageSel = select('pfd-bpage', pages.map(function(p, i) { return {value: i, label: pageName(p)}; }), pages.indexOf(ctx.page));
					pageSel.addEventListener('change', function() { ctx.page = pages[pageSel.value]; });
					put(form, preview, field('Type', typeSel),
						pages.length ? field('Continues on page', pageSel) : el('div', {class: 'pfd-msg pfd-warn'}, ['This file has one page. ' +
							'Add a page first (the + at the bottom left of draw.io), then add the connector.']),
						el('div', {class: 'pfd-msg pfd-hint'}, ['Draw the stream into this connector here, and out of a connector on the other page that ' +
							'points back to this one. Give both halves the same stream number; the second one suggests it. ' +
							'They share one row in the stream table.']));
					placeBtn.disabled = ctx.page == null;

					return;
				}

				var nameIn = el('input', {id: 'pfd-bname', value: ctx.name, placeholder: 'e.g. Cooling water', 'data-focus': true,
					oninput: function() { ctx.name = nameIn.value; placeBtn.disabled = ctx.name.trim() == ''; }});
				put(form, preview,
					field('Name', nameIn),
					field('Boundary type', typeSel),
					el('div', {class: 'pfd-msg pfd-hint'}, ['Boundaries mark where streams enter or leave the process. They don\u2019t get equipment tags.']));
				placeBtn.disabled = ctx.name.trim() == '';
				setTimeout(function() { nameIn.focus(); }, 0);

				return;
			}

			var T = TYPES[ctx.type];
			var tagMsg = el('div', {class: 'pfd-msg'});
			var tagHint = el('div', {class: 'pfd-msg pfd-hint'});
			var tagIn = el('input', {id: 'pfd-tag', class: 'pfd-mono', value: ctx.tag, autocomplete: 'off'});
			var nameIn2 = el('input', {id: 'pfd-name', value: ctx.name, oninput: function() { ctx.name = nameIn2.value; }});
			var areaSel = select('pfd-area', AREAS.map(function(a) { return {value: a.n, label: a.label}; }), ctx.area);
			var energy = energyFields(ctx.energy, false);
			var energyMsg = el('div', {class: 'pfd-msg'});
			energy.elt.addEventListener('input', function()
			{
				var v = energy.read();
				ctx.energy = v;
				setMsg(energyMsg, v.bad.length ? {level: 'err', text: v.bad.join(', ') + ': enter a number, e.g. -410.'} : {level: 'ok', text: ''});
			});

			function updateTag()
			{
				var res = checkTag(ctx.tag, null);
				setMsg(tagMsg, res);
				placeBtn.disabled = res.level == 'err';
				tagHint.innerHTML = ctx.tagDirty ? 'Typed by you. ' :
					'Generated: <b>' + esc(T.prefix) + '</b> = ' + esc(T.label.toLowerCase()) + ', <b>' + Math.floor(ctx.area / 100) +
					'</b> = area ' + ctx.area + ', <b>' + esc(ctx.tag.slice(-2)) + '</b> = next free number in that area.';

				if (ctx.tagDirty)
				{
					tagHint.appendChild(button('Use generated tag', function()
					{
						ctx.tagDirty = false;
						ctx.tag = genTag(T.prefix, ctx.area);
						tagIn.value = ctx.tag;
						updateTag();
					}));
				}
			}

			tagIn.addEventListener('input', function()
			{
				ctx.tag = tagIn.value.toUpperCase();
				ctx.tagDirty = true;
				updateTag();
			});

			areaSel.addEventListener('change', function()
			{
				ctx.area = parseInt(areaSel.value, 10);

				if (!ctx.tagDirty)
				{
					ctx.tag = genTag(T.prefix, ctx.area);
					tagIn.value = ctx.tag;
				}

				updateTag();
			});

			put(form, 
				el('div', {class: 'pfd-preview'}, [typeThumb(ctx.type)]),
				field('Name', nameIn2),
				field('Plant area', areaSel, el('div', {class: 'pfd-msg pfd-hint'}, ['Set this to the plant area the unit belongs to; ' +
					'the tag\u2019s first digit comes from it.'])),
				field('Equipment tag', tagIn, [tagMsg, tagHint]),
				energy.elt, energyMsg,
				el('div', {class: 'pfd-msg pfd-hint'}, ['Optional. Blank and 0 both mean none. Non-zero values are shown under the tag.']));
			updateTag();
		}

		function uploadSymbol()
		{
			var input = el('input', {type: 'file', accept: '.svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg'});

			input.addEventListener('change', function()
			{
				var f = input.files[0];

				if (f == null)
				{
					return;
				}

				if (f.size > 1.5e6)
				{
					toast('That file is over 1.5 MB. Use a smaller SVG or PNG.');

					return;
				}

				var rd = new FileReader();

				rd.onload = function()
				{
					var img = new Image();

					img.onload = function()
					{
						// Fit within 120 x 90 keeping the aspect ratio
						var s = Math.min(120 / (img.naturalWidth || 96), 90 / (img.naturalHeight || 72), 1.5);
						var w = Math.round((img.naturalWidth || 96) * s), h = Math.round((img.naturalHeight || 72) * s);
						showUploadForm(rd.result, f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), w, h);
					};

					img.onerror = function() { toast('That file couldn’t be read as an image.'); };
					img.src = rd.result;
				};

				rd.readAsDataURL(f);
			});

			input.click();
		}

		function showUploadForm(dataUrl, guessName, w, h)
		{
			form.innerHTML = '';
			var nameIn = el('input', {id: 'pfd-up-name', value: guessName});
			var prefixIn = el('input', {id: 'pfd-up-prefix', class: 'pfd-mono', maxlength: '3', placeholder: 'e.g. F'});
			var save = button('Save to My symbols', function()
			{
				var key = 'custom_' + Date.now().toString(36);
				TYPES[key] = {label: nameIn.value.trim(), prefix: prefixIn.value, group: 'My symbols', w: w, h: h, img: dataUrl};
				saveCustomTypes();
				addPalette();
				pickType(key);
				renderTiles();
				renderForm();
				toast('Saved “' + TYPES[key].label + '” to My symbols.');
			}, true);

			function validate()
			{
				prefixIn.value = prefixIn.value.toUpperCase().replace(/[^A-Z]/g, '');
				save.disabled = !(nameIn.value.trim() != '' && /^[A-Z]{1,3}$/.test(prefixIn.value));
			}

			nameIn.addEventListener('input', validate);
			prefixIn.addEventListener('input', validate);
			validate();
			put(form, 
				el('div', {class: 'pfd-preview'}, [el('img', {src: dataUrl, alt: ''})]),
				field('Symbol name', nameIn),
				field('Tag prefix', prefixIn, el('div', {class: 'pfd-msg pfd-hint'}, ['One to three letters, e.g. F for a furnace.'])),
				el('div', {style: 'display:flex;gap:6px'}, [save, button('Back', function() { renderForm(); })]));
			placeBtn.disabled = true;
			prefixIn.focus();
		}

		function place()
		{
			var cell;

			if (ctx.bound != null)
			{
				if ((ctx.btype == 'offpage') ? ctx.page == null : (ctx.btype != 'junction' && ctx.name.trim() == ''))
				{
					return;
				}

				var sz = boundSize(ctx.btype);
				cell = insertNode(boundaryValue(ctx.btype, ctx.name.trim(), ctx.page), boundaryStyle(ctx.btype), sz.w, sz.h);
			}
			else
			{
				if (checkTag(ctx.tag, null).level == 'err')
				{
					return;
				}

				if (ctx.energy.bad != null && ctx.energy.bad.length)
				{
					return;
				}

				var T = TYPES[ctx.type];
				cell = insertNode(equipmentValue(ctx.type, ctx.tag.trim(), ctx.name.trim() || T.label, ctx.area, ctx.energy),
					equipmentStyle(ctx.type), T.w, T.h);
			}

			ui.hideDialog();
			toast('Added ' + nodeShort(cell) + '. Drag it into position.');
		}

		renderTiles();
		renderForm();
		showDialog(replacing ? 'Replace equipment ' + attr(replacing, 'tag') : 'Add equipment',
			replacing ? 'Choose the new symbol. The streams around it stay as they are.' : 'Choose a symbol, check the tag, and add it to the drawing.',
			el('div', {class: 'pfd-cols'}, [tiles, form]),
			[el('span', {class: 'pfd-left'}, [replacing ? 'Undo (Ctrl+Z) puts the old symbol back.' :
				'Placed in the middle of the view. You can also drag symbols from the PFD Symbols palette.']),
			button('Cancel', function() { ui.hideDialog(); }), placeBtn], 780, 640);
	}

	function openNodeEditDialog(cell)
	{
		var isBound = role(cell) == 'boundary';
		var form = el('div', {class: 'pfd-form'});
		var okBtn;

		if (isBound)
		{
			var bt0 = attr(cell, 'btype') || 'feed';
			var nameIn = el('input', {id: 'pfd-bname', value: attr(cell, 'name')});
			// Junctions and off-page connectors keep their own kind; the other boundaries can change type
			var special = bt0 == 'junction' || bt0 == 'offpage';
			var typeSel = select('pfd-btype', Object.keys(BOUNDS).filter(function(k) { return special ? k == bt0 : (k != 'junction' && k != 'offpage'); })
				.map(function(k) { return {value: k, label: BOUNDS[k]}; }), bt0);
			var pages = pageList().filter(function(p) { return p !== ui.currentPage; });
			var pageSel = (bt0 == 'offpage') ? select('pfd-bpage', [{value: '', label: '(choose a page)'}].concat(pages.map(function(p) { return {value: p.getId(), label: pageName(p)}; })),
				attr(cell, 'pfdPage')) : null;

			if (bt0 == 'junction')
			{
				put(form, el('div', {}, ['Split / merge point ', el('b', {}, [attr(cell, 'name')]), '. It has nothing to edit; delete it to remove it.']));
			}
			else if (bt0 == 'offpage')
			{
				var target = pageById(attr(cell, 'pfdPage'));
				put(form, field('Continues on page', pageSel),
					target != null ? el('div', {}, [button('Go to ' + pageName(target), function() { ui.hideDialog(); ui.selectPage(target); })]) : null,
					el('div', {class: 'pfd-msg pfd-hint'}, ['The stream keeps its number on both pages and uses one row of the stream table.']));
			}
			else
			{
				var nameMsg = el('div', {class: 'pfd-msg'});
				nameIn.addEventListener('input', function()
				{
					okBtn.disabled = nameIn.value.trim() == '';
					setMsg(nameMsg, okBtn.disabled ? {level: 'err', text: 'Enter a name, e.g. Cooling water.'} : {level: 'ok', text: ''});
				});
				put(form, field('Name', nameIn, nameMsg), field('Boundary type', typeSel));
			}

			okBtn = button('Apply', function()
			{
				var bt = typeSel.value;

				if (!special && nameIn.value.trim() == '')
				{
					return;
				}
				model.beginUpdate();

				try
				{
					if (bt0 == 'offpage')
					{
						var pg = pageById(pageSel.value);
						setAttrs(cell, {pfdPage: pg ? pg.getId() : null, name: pg ? pageName(pg) : '(choose a page)'});
					}
					else if (bt0 != 'junction')
					{
						setAttrs(cell, {name: nameIn.value.trim(), btype: bt, label: boundaryLabel(bt)});
						model.setStyle(cell, boundaryStyle(bt));
					}
				}
				finally
				{
					model.endUpdate();
				}

				ui.hideDialog();
			}, true);
		}
		else
		{
			var type = attr(cell, 'pfdType'), T = cellType(type);
			var tagIn = el('input', {id: 'pfd-tag', class: 'pfd-mono', value: attr(cell, 'tag'), autocomplete: 'off'});
			var tagMsg = el('div', {class: 'pfd-msg'});
			var nameIn2 = el('input', {id: 'pfd-name', value: attr(cell, 'name')});
			var area = parseInt(attr(cell, 'area'), 10) || DEFAULT_AREA;
			var areaSel = select('pfd-area', AREAS.map(function(a) { return {value: a.n, label: a.label}; }), area);

			function check()
			{
				tagIn.value = tagIn.value.toUpperCase();
				var res = checkTag(tagIn.value, cell);
				var digit = (/^[A-Z]{1,3}-(\d)\d{2}/.exec(tagIn.value.trim()) || [])[1], want = String(Math.floor(parseInt(areaSel.value, 10) / 100));

				// New units start in area 100, so a tag left over from before the area was set is likely
				if (res.level == 'ok' && digit != null && digit != want)
				{
					res = {level: 'warn', text: 'The tag is for area ' + digit + '00, but the unit is in area ' + areaSel.value +
						'. Use Generate tag for the selected area to match them, or keep it.'};
				}

				setMsg(tagMsg, res);
				okBtn.disabled = res.level == 'err';
			}

			tagIn.addEventListener('input', check);
			areaSel.addEventListener('change', check);
			var currentPos = tagPosOf(cell);
			var eqLinked = isEqLinked() && attr(cell, 'eqStatus') == 'linked';
			var energy = energyFields(energyOf(cell), eqLinked);
			var energyMsg = el('div', {class: 'pfd-msg'});
			var modeSel = select('pfd-elabel', LABEL_MODES.map(function(m)
			{
				var cfg = getCfg();
				var page = ENERGY.filter(function(e) { return cfg.pfdEqShow.indexOf(e.key) >= 0; }).map(function(e) { return e.key; }).join(', ');

				return {value: m[0], label: (m[0] == 'page') ? 'Page setting (' + (page || 'none') + (cfg.pfdEqHideZero == '1' ? ', non-zero' : '') + ')' : m[1]};
			}), attr(cell, 'energyLabel') || 'page');
			var posSel = select('pfd-tagpos', TAG_POS.map(function(p) { return {value: p[0], label: p[1]}; })
				.concat([{value: 'auto', label: 'Auto: clear of streams'}]), currentPos);
			put(form, 
				field('Equipment tag', tagIn, [tagMsg, el('div', {class: 'pfd-msg pfd-hint'}, ['For parallel units add a letter: F-201A. ' +
					'Copy and paste it and the copy becomes F-201B. One symbol can stand for both as F-201A/B.'])]),
				el('div', {}, [button('Generate tag for the selected area', function()
				{
					var prefix = (T != null) ? T.prefix : ((/^([A-Z]{1,3})-/.exec(tagIn.value) || [])[1] || 'X');
					tagIn.value = genTag(prefix, parseInt(areaSel.value, 10), cell);
					check();
				})]),
				field('Name', nameIn2),
				field('Plant area', areaSel),
				energy.elt, energyMsg,
				eqLinked ? el('div', {class: 'pfd-box pfd-linked'}, [el('div', {}, ['From ', el('b', {}, [getCfg().pfdEqSheet || getCfg().pfdEqFile]),
					', row ' + attr(cell, 'eqRow') + '. Change these in the spreadsheet; they update here when it syncs.'])]) :
				(isEqLinked() ? el('div', {class: 'pfd-msg pfd-hint'}, ['No row for this tag in the equipment table, so the values are typed here.']) : null),
				field('Energy on this label', modeSel),
				field('Tag position', posSel, el('div', {class: 'pfd-msg pfd-hint'}, ['Move the tag if a stream runs through it. Auto picks the first clear side.'])),
				el('div', {class: 'pfd-msg pfd-hint'}, ['Symbol: ' + ((T == null) ? 'custom symbol' : (TYPES[type] == null) ? T.label + ' (older picture; add a new one to update it)' : T.label)]));
			okBtn = button('Apply', function()
			{
				var ev = energy.read();

				if (!eqLinked && ev.bad.length)
				{
					setMsg(energyMsg, {level: 'err', text: ev.bad.join(', ') + ': enter a number, e.g. -410.'});

					return;
				}

				model.beginUpdate();

				try
				{
					var a = {tag: tagIn.value.trim(), name: nameIn2.value.trim(), area: areaSel.value,
						energyLabel: (modeSel.value == 'page') ? null : modeSel.value};

					if (!eqLinked)
					{
						Object.assign(a, energyAttrs(ev));
					}

					setAttrs(cell, a);
					applyEqRowIfLinked(cell);

					if (posSel.value != currentPos)
					{
						setTagPositions(posSel.value, [cell]);
					}
				}
				finally
				{
					model.endUpdate();
				}

				ui.hideDialog();
			}, true);
			setTimeout(check, 0);
		}

		var ins = allStreams().filter(function(s) { return s.target === cell; });
		var outs = allStreams().filter(function(s) { return s.source === cell; });
		var chips = function(list)
		{
			return el('div', {class: 'pfd-chips'}, list.length ? list.map(function(s) { return el('span', {class: 'pfd-chip', title: attr(s, 'description')}, [attr(s, 'stream')]); }) :
				[el('span', {class: 'pfd-hint'}, ['none'])]);
		};
		put(form, el('div', {class: 'pfd-row2'}, [
			el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Streams in']), chips(ins)]),
			el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Streams out']), chips(outs)])]));

		showDialog(isBound ? 'Edit boundary' : 'Edit equipment ' + attr(cell, 'tag'), null, form,
			[button('Add stream from here', function() { ui.hideDialog(); startStreamPick(cell); }),
			isBound ? null : button('Replace symbol\u2026', function() { ui.hideDialog(); openEquipmentDialog({replace: cell}); }),
			el('span', {class: 'pfd-left'}), button('Cancel', function() { ui.hideDialog(); }), okBtn], 440, isBound ? 440 : 640);
	}

	// ---------------------------------------------------------------------------------
	// Tool 2: Add stream
	// ---------------------------------------------------------------------------------

	var pick = null;
	var hintBar = null;

	function showHint(html)
	{
		if (hintBar == null)
		{
			hintBar = el('div', {class: 'pfd-hintbar'});
			ui.diagramContainer.parentNode.appendChild(hintBar);
		}

		hintBar.innerHTML = '<span>' + html + '</span>';
		hintBar.appendChild(el('button', {onclick: cancelPick}, ['Cancel (Esc)']));
		hintBar.style.display = '';
	}

	function hideHint()
	{
		if (hintBar != null)
		{
			hintBar.style.display = 'none';
		}
	}

	function startStreamPick(from, presetNum)
	{
		var sel = graph.getSelectionCells().map(pfdTarget).filter(isNode);

		if (from == null && sel.length == 2)
		{
			openStreamDialog(null, {from: sel[0], to: sel[1], num: presetNum});

			return;
		}

		pick = {from: from || null, presetNum: presetNum || null};
		graph.clearSelection();
		updatePickHint();
	}

	function updatePickHint()
	{
		if (pick.from == null)
		{
			showHint('Add stream: click the unit or boundary it <b>leaves</b>.');
		}
		else
		{
			showHint('From <b>' + esc(nodeShort(pick.from)) + '</b>: now click where it <b>goes</b>.');
		}
	}

	function cancelPick()
	{
		pick = null;
		hideHint();
	}

	graph.addListener(mxEvent.CLICK, function(sender, evt)
	{
		if (pick == null)
		{
			return;
		}

		evt.consume();
		var cell = pfdTarget(evt.getProperty('cell'));

		if (!isNode(cell))
		{
			return;
		}

		if (pick.from == null)
		{
			pick.from = cell;
			updatePickHint();
		}
		else if (cell === pick.from)
		{
			toast('Pick a different unit for the stream to enter.');
		}
		else
		{
			var from = pick.from, preset = pick.presetNum;
			cancelPick();
			openStreamDialog(null, {from: from, to: cell, num: preset});
		}
	});

	mxEvent.addListener(document, 'keydown', function(evt)
	{
		if (pick != null && evt.key == 'Escape')
		{
			cancelPick();
		}
	});

	// For a stream into or out of an off-page connector: the number of its other half on the
	// connector's page, if that half exists and isn't continued here yet
	function continuationNum(from, to)
	{
		var conn = isOffpage(from) ? from : isOffpage(to) ? to : null;

		if (conn == null)
		{
			return null;
		}

		var here = ui.currentPage != null ? ui.currentPage.getId() : null, there = attr(conn, 'pfdPage');
		var usedHere = {};
		allStreams().forEach(function(e) { usedHere[keyNorm(attr(e, 'stream'))] = true; });

		// Leaving through a connector here means the other half arrives from a connector there, and the reverse
		var match = otherPages(function(c) { return isStream(c) && isOffpage(conn === from ? c.target : c.source); }).filter(function(o)
		{
			var other = (conn === from) ? o.cell.target : o.cell.source;

			return o.page.getId() == there && attr(other, 'pfdPage') == here && !usedHere[keyNorm(attr(o.cell, 'stream'))];
		})[0];

		return match ? attr(match.cell, 'stream') : null;
	}

	// Opens the add dialog (edge == null) or the edit dialog for an existing stream
	function openStreamDialog(edge, init)
	{
		var adding = edge == null;
		var ctx = adding ? {
			from: init.from, to: init.to, kind: 'material',
			desc: '', phase: 'Solid', flow: '', temp: '', pressure: '', gauge: false, duty: '', enthalpy: '', numDirty: init.num != null
		} : {
			// Value fields hold text in the page's units
			from: edge.source, to: edge.target, kind: attr(edge, 'kind') || 'material', num: attr(edge, 'stream'),
			desc: attr(edge, 'description'), phase: attr(edge, 'phase') || 'Solid', flow: inputQ('flow', attr(edge, 'massFlow'), getCfg()),
			temp: inputQ('temp', attr(edge, 'temperature'), getCfg()), pressure: inputQ('pressure', attr(edge, 'pressure'), getCfg()),
			gauge: attr(edge, 'pressureBasis') == 'g', duty: inputQ('energy', attr(edge, 'duty'), getCfg()),
			enthalpy: inputQ('energy', attr(edge, 'enthalpy'), getCfg()), numDirty: true,
			// null = follow the page's label settings
			labelKeys: attr(edge, 'labelKeys') ? streamLabelKeys(edge, getCfg()) : null
		};

		if (adding)
		{
			ctx.num = (init.num != null) ? init.num : (continuationNum(init.from, init.to) || nextStreamNum(ctx.kind));
		}

		// Energy streams (Q1, Q2…) only exist in diagrams made before 0.10.0
		var legacyEnergy = !adding && ctx.kind == 'energy';
		var nodes = allNodes();
		var nodeOpts = nodes.map(function(n, i) { return {value: i, label: nodeLabel(n)}; });
		var body = el('div', {class: 'pfd-form'});
		var okBtn = button(adding ? 'Add stream' : 'Apply', submit, true);

		function render()
		{
			body.innerHTML = '';
			var fromSel = select('pfd-from', nodeOpts, nodes.indexOf(ctx.from));
			var toSel = select('pfd-to', nodeOpts, nodes.indexOf(ctx.to));
			var numIn = el('input', {id: 'pfd-num', class: 'pfd-mono', value: ctx.num, autocomplete: 'off'});
			var numMsg = el('div', {class: 'pfd-msg'});
			var kindSel = select('pfd-kind', [{value: 'material', label: 'Material'}, {value: 'energy', label: 'Energy (older diagrams)'}], ctx.kind);
			var descIn = el('input', {id: 'pfd-desc', value: ctx.desc, placeholder: 'e.g. Caster cooling water', 'data-focus': true});
			var vals = el('div', {class: 'pfd-form'});

			fromSel.addEventListener('change', function() { ctx.from = nodes[fromSel.value]; });
			toSel.addEventListener('change', function() { ctx.to = nodes[toSel.value]; });
			descIn.addEventListener('input', function() { ctx.desc = descIn.value; });
			kindSel.addEventListener('change', function()
			{
				ctx.kind = kindSel.value;

				if (!ctx.numDirty)
				{
					ctx.num = nextStreamNum(ctx.kind);
				}

				render();
			});
			numIn.addEventListener('input', function()
			{
				ctx.num = numIn.value.trim().toUpperCase();
				ctx.numDirty = true;

				// A linked stream given another number leaves its row's values behind; they come back if the
				// number is changed back
				if (!adding && streamStatus(edge) == 'linked')
				{
					var same = keyNorm(ctx.num) == keyNorm(attr(edge, 'stream'));

					if (!same && ctx.kept == null)
					{
						ctx.kept = {flow: ctx.flow, temp: ctx.temp, pressure: ctx.pressure, gauge: ctx.gauge, enthalpy: ctx.enthalpy, duty: ctx.duty};
						ctx.flow = ctx.temp = ctx.pressure = ctx.enthalpy = ctx.duty = '';
						ctx.gauge = false;
					}
					else if (same && ctx.kept != null)
					{
						Object.assign(ctx, ctx.kept);
						ctx.kept = null;
					}
				}

				var res = checkNum(ctx.num, edge, isOffpage(ctx.from) || isOffpage(ctx.to));
				setMsg(numMsg, res);
				okBtn.disabled = res.level == 'err';
				renderVals(vals);
			});

			put(body, 
				el('div', {class: 'pfd-row2'}, [field('From', fromSel), field('To', toSel)]),
				el('div', {class: 'pfd-row2'}, [field('Stream number', numIn, numMsg), legacyEnergy ? field('Stream type', kindSel) : null]),
				legacyEnergy ? el('div', {class: 'pfd-msg pfd-hint'}, ['Energy streams are from an older version. Heat and power now go in ' +
					'the units\u2019 W, R and Q fields; delete this stream once they\u2019re there, or make it a material stream.']) : null,
				field('Description', descIn),
				vals,
				ctx.kind == 'energy' ? null : labelChoice());

			var res = checkNum(ctx.num, edge, isOffpage(ctx.from) || isOffpage(ctx.to));
			setMsg(numMsg, res);
			okBtn.disabled = res.level == 'err';
			renderVals(vals);
		}

		function renderVals(vals)
		{
			vals.innerHTML = '';
			var cfg = getCfg();
			var hit = (isLinked() && lastTable != null) ? findRow(lastTable, cfg, ctx.num) : null;
			var linkedNow = !adding && streamStatus(edge) == 'linked' && keyNorm(ctx.num) == keyNorm(attr(edge, 'stream'));

			if (hit != null || linkedNow)
			{
				// Stored values, shown in the page's units
				var src = hit != null ? rowValues(hit.row, cfg) : {flow: num(attr(edge, 'massFlow')), temp: num(attr(edge, 'temperature')),
					pressure: num(attr(edge, 'pressure')), gauge: attr(edge, 'pressureBasis') == 'g', duty: num(attr(edge, 'duty')),
					enthalpy: num(attr(edge, 'enthalpy')), phase: ctx.phase};
				var rowNo = hit != null ? hit.sheetRow : attr(edge, 'tableRow');
				var q = function(qty, v) { var t = showQ(qty, v, cfg); return (t != null) ? t + ' ' + cfg[QTY[qty].cfg] : '\u2014'; };
				put(vals, el('div', {class: 'pfd-box pfd-linked'}, [
					el('b', {}, ['From the stream table' + (rowNo ? ' · row ' + rowNo : '') + ' of ' + cfg.pfdTableFile]),
					(ctx.kind == 'energy') ? ro('Duty', q('energy', src.duty)) :
						[ro('Phase', src.phase || '\u2014'), ro('Mass flow', q('flow', src.flow)), ro('Temperature', q('temp', src.temp)),
						ro('Pressure', q('pressure', src.pressure) + (src.gauge && src.pressure != null ? ' (gauge)' : '')),
						ro('Enthalpy (ref. ' + cfg.pfdHRef + ' \u00b0C)', q('energy', src.enthalpy))],
					el('div', {class: 'pfd-msg pfd-hint'}, ['Change these in the spreadsheet, save it, then sync (PFD Tools › Sync now).'])]));

				return;
			}

			if (isLinked())
			{
				put(vals, el('div', {class: 'pfd-box pfd-missing'}, ['No row for stream ' + ctx.num + ' in ' + getCfg().pfdTableFile +
					(lastTable == null ? ' as of the last sync' : '') + '. Typed values are used until a row exists.' +
					(ctx.kept != null ? ' The values from stream ' + attr(edge, 'stream') + '\u2019s row stay with that row.' : '')]));
			}

			if (ctx.kind == 'energy')
			{
				var dutyIn = el('input', {id: 'pfd-duty', class: 'pfd-mono', inputmode: 'decimal', value: ctx.duty,
					oninput: function() { ctx.duty = dutyIn.value; }});
				put(vals, field('Duty (' + cfg.pfdHUnit + ')', dutyIn));
			}
			else
			{
				var phaseSel = select('pfd-phase', PHASES.map(function(p) { return {value: p, label: p}; }), ctx.phase);
				phaseSel.addEventListener('change', function() { ctx.phase = phaseSel.value; });
				var flowIn = el('input', {id: 'pfd-flow', class: 'pfd-mono', inputmode: 'decimal', value: ctx.flow, placeholder: 'optional',
					oninput: function() { ctx.flow = flowIn.value; }});
				var tempIn = el('input', {id: 'pfd-temp', class: 'pfd-mono', inputmode: 'decimal', value: ctx.temp, placeholder: 'optional',
					oninput: function() { ctx.temp = tempIn.value; }});
				var hIn = el('input', {id: 'pfd-enthalpy', class: 'pfd-mono', inputmode: 'decimal', value: ctx.enthalpy, placeholder: 'optional',
					oninput: function() { ctx.enthalpy = hIn.value; }});
				var pIn = el('input', {id: 'pfd-pressure', class: 'pfd-mono', inputmode: 'decimal', value: ctx.pressure, placeholder: 'optional',
					oninput: function() { ctx.pressure = pIn.value; }});
				var basisSel = select('pfd-pbasis', [{value: 'a', label: 'Absolute'}, {value: 'g', label: 'Gauge'}], ctx.gauge ? 'g' : 'a');
				basisSel.addEventListener('change', function() { ctx.gauge = basisSel.value == 'g'; });
				put(vals, field('Phase', phaseSel),
					el('div', {class: 'pfd-row2'}, [field('Mass flow (' + cfg.pfdUFlow + ')', flowIn), field('Temperature (' + cfg.pfdUTemp + ')', tempIn)]),
					el('div', {class: 'pfd-row2'}, [field('Pressure (' + cfg.pfdUPress + ')', pIn), field('Pressure basis', basisSel)]),
					field('Enthalpy (' + cfg.pfdHUnit + ', relative to ' + cfg.pfdHRef + ' \u00b0C)', hIn,
						el('div', {class: 'pfd-msg pfd-hint'}, ['Units are set under PFD Tools \u203a Units and labels.'])));
			}
		}

		// Which lines this stream's label shows: the page setting, or its own choice
		function labelChoice()
		{
			var cfg = getCfg(), keys = allLabelKeys(cfg);
			var names = {F: 'Mass flow', T: 'Temperature', P: 'Pressure', H: 'Enthalpy'};
			var pageKeys = streamLabelKeys({value: makeObj({})}, cfg);
			var modeSel = select('pfd-lblmode', [{value: 'page', label: 'Page setting (Units and labels)'}, {value: 'own', label: 'Choose for this stream'}],
				ctx.labelKeys == null ? 'page' : 'own');
			var boxes = el('div', {class: 'pfd-checks'});
			var current = ctx.labelKeys || pageKeys;

			keys.forEach(function(k, i)
			{
				var box = el('input', {type: 'checkbox', id: 'pfd-lk-' + i, checked: current.indexOf(k) >= 0, disabled: ctx.labelKeys == null});
				box.addEventListener('change', function()
				{
					var list = (ctx.labelKeys || []).filter(function(x) { return x != k; });
					if (box.checked) list.push(k);
					ctx.labelKeys = keys.filter(function(x) { return list.indexOf(x) >= 0; });
				});
				boxes.appendChild(el('label', {class: 'pfd-check', for: box.id}, [box, names[k] || k.substring(2)]));
			});

			modeSel.addEventListener('change', function()
			{
				ctx.labelKeys = (modeSel.value == 'own') ? pageKeys.slice() : null;
				render();
			});

			return el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['On this stream\u2019s label']), modeSel, boxes]);
		}

		function ro(k, v)
		{
			return el('div', {class: 'pfd-ro'}, [el('span', {}, [k]), el('b', {class: 'pfd-mono'}, [v])]);
		}

		function submit()
		{
			if (checkNum(ctx.num, edge, isOffpage(ctx.from) || isOffpage(ctx.to)).level == 'err')
			{
				return;
			}

			if (ctx.from === ctx.to)
			{
				toast('A stream needs two different ends.');

				return;
			}

			// Typed in the page's units; stored in kg/h, °C, kPa and kW
			var c = getCfg(), typed = function(qty, t) { return fromDisplay(qty, num(String(t).replace(/\u2212/g, '-')), c); };
			var d = {from: ctx.from, to: ctx.to, num: ctx.num, kind: ctx.kind, desc: ctx.desc.trim(), phase: ctx.phase,
				flow: typed('flow', ctx.flow), temp: typed('temp', ctx.temp), pressure: typed('pressure', ctx.pressure), gauge: ctx.gauge,
				duty: typed('energy', ctx.duty), enthalpy: typed('energy', ctx.enthalpy), labelKeys: ctx.labelKeys};
			ui.hideDialog();

			if (adding)
			{
				var e = insertStream(d);
				var st = streamStatus(e);
				toast(st == 'linked' ? 'Stream ' + d.num + ' added and linked to the stream table.' :
					st == 'missing' ? 'Stream ' + d.num + ' added. It has no spreadsheet row yet, so it’s flagged.' :
					'Stream ' + d.num + ' added.');

				if (st == 'linked')
				{
					flash([e]);
				}
			}
			else
			{
				var linked = streamStatus(edge) == 'linked' && keyNorm(d.num) == keyNorm(attr(edge, 'stream'));
				var relinked = streamStatus(edge) == 'linked' && !linked;
				model.beginUpdate();

				try
				{
					var a = streamAttrs(d);

					if (linked)
					{
						// Linked values belong to the spreadsheet
						delete a.massFlow;
						delete a.temperature;
						delete a.duty;
						delete a.enthalpy;
						delete a.pressure;
						delete a.pressureBasis;
						delete a.phase;
					}

					setAttrs(edge, a);

					// Its old row no longer applies; the next lines find the new number's row, if any
					if (relinked)
					{
						setAttrs(edge, {tableStatus: 'missing', tableRow: null, extraVals: null});
					}

					if (edge.source !== d.from)
					{
						model.setTerminal(edge, d.from, true);
					}

					if (edge.target !== d.to)
					{
						model.setTerminal(edge, d.to, false);
					}

					if (isLinked() && lastTable != null)
					{
						applyRowToStream(edge, lastTable, getCfg());
					}
				}
				finally
				{
					model.endUpdate();
				}
			}
		}

		render();
		showDialog(adding ? 'Add stream' : 'Edit stream ' + ctx.num,
			nodeShort(ctx.from) + ' → ' + nodeShort(ctx.to),
			body, [button('Cancel', function() { ui.hideDialog(); }), okBtn], 500, 620);
	}

	// Turns plain connectors between PFD units into numbered streams
	function convertSelectedEdges()
	{
		var edges = graph.getSelectionCells().filter(function(c)
		{
			return model.isEdge(c) && !isStream(c) && isNode(c.source) && isNode(c.target);
		});

		if (edges.length == 0)
		{
			toast('Select one or more arrows that connect two PFD units or boundaries.');

			return;
		}

		model.beginUpdate();

		try
		{
			edges.forEach(function(e)
			{
				var desc = (typeof e.value === 'string') ? e.value : attr(e, 'label');
				setAttrs(e, streamAttrs({num: nextStreamNum('material'), kind: 'material', desc: desc.replace(/<[^>]*>/g, ''), phase: 'Solid'}));
				model.setStyle(e, streamStyle());
				var geo = e.geometry.clone();
				geo.offset = labelOffset(e.source, e.target, e);
				model.setGeometry(e, geo);
				createMarker(e);
			});
		}
		finally
		{
			model.endUpdate();
		}

		toast('Converted ' + edges.length + ' arrow' + (edges.length > 1 ? 's' : '') + ' to streams.');
	}

	// Re-places value labels beside each stream's current route (selected streams, or all)
	function tidyLabels()
	{
		var sel = graph.getSelectionCells().map(pfdTarget).filter(isStream);
		var edges = sel.length ? sel : allStreams();

		model.beginUpdate();

		try
		{
			edges.forEach(function(e)
			{
				var geo = e.geometry.clone();
				geo.x = 0;
				geo.y = 0;
				geo.offset = labelOffset(e.source, e.target, e);
				model.setGeometry(e, geo);
			});
		}
		finally
		{
			model.endUpdate();
		}

		toast(edges.length ? 'Repositioned labels on ' + edges.length + ' stream' + (edges.length == 1 ? '' : 's') + '.' : 'There are no streams on this page.');
	}

	// ---------------------------------------------------------------------------------
	// Equipment tag position
	// ---------------------------------------------------------------------------------

	// The order is also the preference order for automatic placement
	var TAG_POS = [
		['top-left', 'Top left', {verticalLabelPosition: 'top', verticalAlign: 'bottom', labelPosition: 'center', align: 'left'}],
		['top', 'Top', {verticalLabelPosition: 'top', verticalAlign: 'bottom', labelPosition: 'center', align: 'center'}],
		['top-right', 'Top right', {verticalLabelPosition: 'top', verticalAlign: 'bottom', labelPosition: 'center', align: 'right'}],
		['bottom-left', 'Bottom left', {verticalLabelPosition: 'bottom', verticalAlign: 'top', labelPosition: 'center', align: 'left'}],
		['bottom', 'Bottom', {verticalLabelPosition: 'bottom', verticalAlign: 'top', labelPosition: 'center', align: 'center'}],
		['bottom-right', 'Bottom right', {verticalLabelPosition: 'bottom', verticalAlign: 'top', labelPosition: 'center', align: 'right'}],
		['right', 'Right', {verticalLabelPosition: 'middle', verticalAlign: 'middle', labelPosition: 'right', align: 'left'}],
		['left', 'Left', {verticalLabelPosition: 'middle', verticalAlign: 'middle', labelPosition: 'left', align: 'right'}]
	];

	function tagPosOf(cell)
	{
		// mxGraph's defaults for keys a style leaves out
		var defaults = {verticalLabelPosition: 'middle', verticalAlign: 'middle', labelPosition: 'center', align: 'center'};
		var style = graph.getCellStyle(cell);

		for (var i = 0; i < TAG_POS.length; i++)
		{
			var spec = TAG_POS[i][2];

			if (Object.keys(spec).every(function(k) { return (style[k] || defaults[k]) == spec[k]; }))
			{
				return TAG_POS[i][0];
			}
		}

		return 'top-left';
	}

	function setTagStyle(cell, pos)
	{
		var spec = TAG_POS.filter(function(p) { return p[0] == pos; })[0];

		if (spec == null)
		{
			return;
		}

		var style = cell.style || '', s = spec[2];

		for (var k in s)
		{
			style = mxUtils.setStyle(style, k, s[k]);
		}

		// A small gap between tag and symbol on whichever side the tag is
		style = mxUtils.setStyle(style, 'spacingBottom', (s.verticalLabelPosition == 'top') ? 2 : null);
		style = mxUtils.setStyle(style, 'spacingTop', (s.verticalLabelPosition == 'bottom') ? 2 : null);
		style = mxUtils.setStyle(style, 'spacingLeft', (s.labelPosition == 'right') ? 4 : null);
		style = mxUtils.setStyle(style, 'spacingRight', (s.labelPosition == 'left') ? 4 : null);

		if (style != cell.style)
		{
			model.setStyle(cell, style);
		}
	}

	function segmentHitsRect(p1, p2, r)
	{
		var inside = function(p) { return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height; };

		if (inside(p1) || inside(p2))
		{
			return true;
		}

		var c = [[r.x, r.y, r.x + r.width, r.y], [r.x + r.width, r.y, r.x + r.width, r.y + r.height],
			[r.x, r.y + r.height, r.x + r.width, r.y + r.height], [r.x, r.y, r.x, r.y + r.height]];

		return c.some(function(e) { return mxUtils.intersection(p1.x, p1.y, p2.x, p2.y, e[0], e[1], e[2], e[3]) != null; });
	}

	// Picks the first position (in TAG_POS order) where the tag crosses no stream and covers no
	// stream label, marker or other shape; failing that, the one with the fewest conflicts.
	// Works in screen coordinates on the current view.
	function bestTagPos(cell)
	{
		var state = graph.view.getState(cell);

		if (state == null)
		{
			return null;
		}

		var s = graph.view.scale;
		var tb = (state.text != null) ? state.text.boundingBox : null;
		var lw = (tb != null && tb.width > 0) ? tb.width : attr(cell, 'tag').length * 8.5 * s;
		var lh = (tb != null && tb.height > 0) ? tb.height : 17 * s;
		var gap = 2 * s, side = 4 * s;
		var segments = [], boxes = [];

		model.filterDescendants(function(c)
		{
			var st = graph.view.getState(c);

			if (st == null || c === cell || !graph.isCellVisible(c))
			{
				return false;
			}

			if (model.isEdge(c) && st.absolutePoints != null)
			{
				for (var i = 1; i < st.absolutePoints.length; i++)
				{
					if (st.absolutePoints[i - 1] != null && st.absolutePoints[i] != null)
					{
						segments.push([st.absolutePoints[i - 1], st.absolutePoints[i]]);
					}
				}
			}
			else if (model.isVertex(c))
			{
				boxes.push(new mxRectangle(st.x, st.y, st.width, st.height));
			}

			// Stream value labels and other tags
			if (st.text != null && st.text.boundingBox != null && st.text.boundingBox.width > 0 && !(model.isVertex(c) && role(c) == 'marker'))
			{
				boxes.push(st.text.boundingBox);
			}

			return false;
		});

		var best = null;

		TAG_POS.forEach(function(p, order)
		{
			var v = p[2], x, y;

			if (v.labelPosition == 'left') { x = state.x - side - lw; y = state.getCenterY() - lh / 2; }
			else if (v.labelPosition == 'right') { x = state.x + state.width + side; y = state.getCenterY() - lh / 2; }
			else
			{
				x = (v.align == 'left') ? state.x : (v.align == 'right') ? state.x + state.width - lw : state.getCenterX() - lw / 2;
				y = (v.verticalLabelPosition == 'top') ? state.y - gap - lh : state.y + state.height + gap;
			}

			var r = new mxRectangle(x, y, lw, lh);
			var score = 0;

			segments.forEach(function(sg) { if (segmentHitsRect(sg[0], sg[1], r)) score += 3; });
			boxes.forEach(function(b) { if (mxUtils.intersects(r, b)) score += 2; });

			if (best == null || score < best.score)
			{
				best = {pos: p[0], score: score, order: order};
			}
		});

		return best;
	}

	// pos is a TAG_POS key or 'auto'. Applies to the selected equipment, or every unit for 'auto'
	// when nothing is selected.
	function setTagPositions(pos, cells)
	{
		cells = cells || graph.getSelectionCells().map(pfdTarget).filter(function(c) { return c != null && role(c) == 'equipment'; });

		if (cells.length == 0)
		{
			if (pos != 'auto')
			{
				toast('Select one or more pieces of equipment first.');

				return;
			}

			cells = allEquipment();
		}

		var blocked = 0;

		model.beginUpdate();

		try
		{
			cells.forEach(function(c)
			{
				var p = pos;

				if (pos == 'auto')
				{
					var best = bestTagPos(c);
					p = (best != null) ? best.pos : 'top-left';
					blocked += (best != null && best.score > 0) ? 1 : 0;
				}

				setTagStyle(c, p);
			});
		}
		finally
		{
			model.endUpdate();
		}

		if (pos == 'auto')
		{
			toast('Placed ' + cells.length + ' tag' + (cells.length == 1 ? '' : 's') + ' clear of streams' +
				(blocked > 0 ? '. ' + blocked + ' still touch' + (blocked == 1 ? 'es' : '') + ' something on every side; move the unit or drag a stream to make room.' : '.'));
		}
	}

	// ---------------------------------------------------------------------------------
	// Tool 3: Stream table (.xlsx / .csv)
	// ---------------------------------------------------------------------------------

	var lastTable = null;     // last table read this session: {file, sheet, sheets, columns, rows, header}
	var tableSource = null;   // how to read the file again: {kind: 'path'|'handle'|'once', path, handle, name}
	var lastEqTable = null;   // the same for the equipment table
	var eqSource = null;      // only set when the equipment table is a separate file

	function parseCSV(text)
	{
		var rows = [], row = [], cell = '', q = false;

		for (var i = 0; i < text.length; i++)
		{
			var ch = text[i];

			if (q)
			{
				if (ch == '"')
				{
					if (text[i + 1] == '"') { cell += '"'; i++; }
					else q = false;
				}
				else cell += ch;
			}
			else if (ch == '"') q = true;
			else if (ch == ',') { row.push(cell); cell = ''; }
			else if (ch == '\n' || ch == '\r')
			{
				if (ch == '\r' && text[i + 1] == '\n') i++;
				row.push(cell); rows.push(row); row = []; cell = '';
			}
			else cell += ch;
		}

		if (cell !== '' || row.length > 0)
		{
			row.push(cell);
			rows.push(row);
		}

		return rows;
	}

	// Minimal .xlsx reader: unzip with the browser's DecompressionStream, then read the
	// workbook, shared strings and one sheet. Formula cells use the value Excel saved.
	// Reads a zip's central directory; entries keep what's needed to copy them into a new zip
	function readZip(bytes)
	{
		var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		var eocd = -1;

		for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
		{
			if (dv.getUint32(i, true) == 0x06054b50)
			{
				eocd = i;
				break;
			}
		}

		if (eocd < 0)
		{
			throw new Error('This isn’t a valid .xlsx file.');
		}

		var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true);
		var entries = [], files = {}, td = new TextDecoder();

		for (var n = 0; n < count && dv.getUint32(p, true) == 0x02014b50; n++)
		{
			var nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
			var e = {
				nameBytes: bytes.slice(p + 46, p + 46 + nameLen), flags: dv.getUint16(p + 8, true),
				method: dv.getUint16(p + 10, true), time: dv.getUint16(p + 12, true), date: dv.getUint16(p + 14, true),
				crc: dv.getUint32(p + 16, true), csize: dv.getUint32(p + 20, true), usize: dv.getUint32(p + 24, true),
				intAttr: dv.getUint16(p + 36, true), extAttr: dv.getUint32(p + 38, true), offset: dv.getUint32(p + 42, true)
			};
			e.name = td.decode(e.nameBytes);
			entries.push(e);
			files[e.name] = e;
			p += 46 + nameLen + extraLen + commentLen;
		}

		function raw(e)
		{
			var start = e.offset + 30 + dv.getUint16(e.offset + 26, true) + dv.getUint16(e.offset + 28, true);

			return bytes.subarray(start, start + e.csize);
		}

		async function readBytes(name)
		{
			var e = files[name];

			if (e == null)
			{
				return null;
			}

			if (e.method == 8)
			{
				return new Uint8Array(await new Response(new Blob([raw(e)]).stream()
					.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
			}
			else if (e.method != 0)
			{
				throw new Error('Unsupported compression in .xlsx file.');
			}

			return raw(e);
		}

		return {entries: entries, files: files, raw: raw, readBytes: readBytes};
	}

	async function openXlsx(bytes)
	{
		var zip = readZip(bytes), td = new TextDecoder();

		async function read(name)
		{
			var data = await zip.readBytes(name);

			return (data != null) ? new DOMParser().parseFromString(td.decode(data), 'application/xml') : null;
		}

		var wb = await read('xl/workbook.xml'), rels = await read('xl/_rels/workbook.xml.rels');

		if (wb == null || rels == null)
		{
			throw new Error('This .xlsx file has no workbook.');
		}

		var relMap = {};
		Array.from(rels.getElementsByTagName('Relationship')).forEach(function(r) { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });

		var strings = [], ss = await read('xl/sharedStrings.xml');

		if (ss != null)
		{
			Array.from(ss.getElementsByTagName('si')).forEach(function(si)
			{
				strings.push(Array.from(si.getElementsByTagName('t')).map(function(t) { return t.textContent; }).join(''));
			});
		}

		var sheets = Array.from(wb.getElementsByTagName('sheet')).map(function(s)
		{
			var target = relMap[s.getAttribute('r:id')] || '';
			target = target.replace(/^\//, '');

			return {name: s.getAttribute('name'), path: (target.indexOf('xl/') == 0) ? target : 'xl/' + target};
		});

		async function readSheet(name)
		{
			var sh = sheets.filter(function(s) { return s.name == name; })[0] || sheets[0];
			var doc = await read(sh.path);
			var out = [], noResult = [];

			Array.from(doc.getElementsByTagName('row')).forEach(function(r)
			{
				var ri = parseInt(r.getAttribute('r'), 10) - 1, row = [];

				Array.from(r.getElementsByTagName('c')).forEach(function(c)
				{
					var ref = /^([A-Z]+)/.exec(c.getAttribute('r') || '');
					var ci = 0;

					if (ref != null)
					{
						for (var k = 0; k < ref[1].length; k++) ci = ci * 26 + (ref[1].charCodeAt(k) - 64);
						ci--;
					}
					else
					{
						ci = row.length;
					}

					var t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';

					// A formula with no saved result reads as blank; remembered so the student can be told
					if (v == null && c.getElementsByTagName('f')[0] != null)
					{
						noResult.push({r: isNaN(ri) ? out.length : ri, c: ci});
					}

					if (t == 's') val = (v != null) ? strings[parseInt(v.textContent, 10)] : '';
					else if (t == 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map(function(x) { return x.textContent; }).join('');
					else if (t == 'b') val = (v != null && v.textContent == '1') ? 'TRUE' : 'FALSE';
					else if (v != null) val = (t == 'str' || t == 'e') ? v.textContent : (num(v.textContent) != null ? num(v.textContent) : v.textContent);

					row[ci] = val;
				});

				out[isNaN(ri) ? out.length : ri] = row;
			});

			for (var j = 0; j < out.length; j++)
			{
				out[j] = out[j] || [];
			}

			out.noResult = noResult;

			return out;
		}

		return {
			sheets: sheets.map(function(s) { return s.name; }), readSheet: readSheet, zip: zip,
			sheetPath: function(name) { return (sheets.filter(function(s) { return s.name == name; })[0] || sheets[0]).path; }
		};
	}

	// --- Writing stream numbers back into the workbook ---

	var CRC_TABLE = null;

	function crc32(data)
	{
		if (CRC_TABLE == null)
		{
			CRC_TABLE = new Uint32Array(256);

			for (var n = 0; n < 256; n++)
			{
				var c = n;

				for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);

				CRC_TABLE[n] = c >>> 0;
			}
		}

		var crc = 0xFFFFFFFF;

		for (var i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);

		return (crc ^ 0xFFFFFFFF) >>> 0;
	}

	// Writes a new zip: replaced entries are compressed again, every other entry is copied byte for byte
	async function rebuildZip(zip, replace)
	{
		var parts = [], central = [], offset = 0;

		for (var i = 0; i < zip.entries.length; i++)
		{
			var e = zip.entries[i], data, crc, csize, usize, method = e.method;

			if (replace[e.name] != null)
			{
				usize = replace[e.name].length;
				crc = crc32(replace[e.name]);
				data = new Uint8Array(await new Response(new Blob([replace[e.name]]).stream()
					.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
				csize = data.length;
				method = 8;
			}
			else
			{
				data = zip.raw(e);
				crc = e.crc;
				csize = e.csize;
				usize = e.usize;
			}

			// Sizes and CRC go in the headers, so the "data descriptor follows" flag is cleared
			var flags = e.flags & ~0x0008, nl = e.nameBytes.length;
			var lh = new DataView(new ArrayBuffer(30));
			lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, flags, true);
			lh.setUint16(8, method, true); lh.setUint16(10, e.time, true); lh.setUint16(12, e.date, true);
			lh.setUint32(14, crc, true); lh.setUint32(18, csize, true); lh.setUint32(22, usize, true);
			lh.setUint16(26, nl, true); lh.setUint16(28, 0, true);
			parts.push(new Uint8Array(lh.buffer), e.nameBytes, data);

			var ch = new DataView(new ArrayBuffer(46));
			ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
			ch.setUint16(8, flags, true); ch.setUint16(10, method, true); ch.setUint16(12, e.time, true);
			ch.setUint16(14, e.date, true); ch.setUint32(16, crc, true); ch.setUint32(20, csize, true);
			ch.setUint32(24, usize, true); ch.setUint16(28, nl, true); ch.setUint16(36, e.intAttr, true);
			ch.setUint32(38, e.extAttr, true); ch.setUint32(42, offset, true);
			central.push(new Uint8Array(ch.buffer), e.nameBytes);

			offset += 30 + nl + csize;
		}

		var cdSize = central.reduce(function(s, b) { return s + b.length; }, 0);
		var end = new DataView(new ArrayBuffer(22));
		end.setUint32(0, 0x06054b50, true); end.setUint16(8, zip.entries.length, true);
		end.setUint16(10, zip.entries.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);

		return new Uint8Array(await new Blob(parts.concat(central, [new Uint8Array(end.buffer)])).arrayBuffer());
	}

	function colLetter(i)
	{
		var s = '';

		for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s;

		return s;
	}

	function escXml(s)
	{
		return String(s).replace(/[&<>"]/g, function(c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; });
	}

	function csvField(v)
	{
		v = String((v != null) ? v : '');

		return /[",\r\n]|^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
	}

	// Keeps the workbook's own style for a new number: numbers stay numbers, "S-08" stays "S-05"
	function formatKey(oldVal, newKey)
	{
		var n = /^(\D*?)(\d+)$/.exec(newKey);

		if (typeof oldVal === 'number')
		{
			return /^\d+$/.test(newKey) ? Number(newKey) : newKey;
		}

		var o = /^(\s*\D*?)(\d+)(\s*)$/.exec(String(oldVal));

		if (o == null || n == null || /^\s*q/i.test(o[1]) != /^q/i.test(n[1]))
		{
			return newKey;
		}

		var digits = (o[2].length > n[2].length && o[2].charAt(0) == '0') ? n[2].padStart(o[2].length, '0') : n[2];

		return o[1] + digits + o[3];
	}

	// Rewrites the stream-number cells listed in changes ({sheetRow, value}). Only those cells change;
	// rows are never moved, so formulas that refer to cells keep pointing at the same streams.
	async function rewriteKeys(bytes, fileName, sheetName, keyCol, columns, changes)
	{
		var colIdx = columns.indexOf(keyCol);

		if (colIdx < 0)
		{
			throw new Error('The column “' + keyCol + '” isn’t in ' + fileName + ' any more.');
		}

		if (/\.csv$/i.test(fileName))
		{
			var text = new TextDecoder().decode(bytes);
			var bom = text.charAt(0) == '﻿';
			text = bom ? text.substring(1) : text;
			var eol = (text.indexOf('\r\n') >= 0) ? '\r\n' : '\n';
			var trailing = /\r?\n$/.test(text);
			var grid = parseCSV(text);

			changes.forEach(function(c)
			{
				var row = grid[c.sheetRow - 1];

				if (row != null)
				{
					while (row.length <= colIdx) row.push('');
					row[colIdx] = String(c.value);
				}
			});

			var out = grid.map(function(r) { return r.map(csvField).join(','); }).join(eol) + (trailing ? eol : '');

			return new TextEncoder().encode((bom ? '﻿' : '') + out);
		}

		var x = await openXlsx(bytes), td = new TextDecoder(), te = new TextEncoder();
		var sheetPath = x.sheetPath(sheetName);
		var xml = td.decode(await x.zip.readBytes(sheetPath));
		var letter = colLetter(colIdx), problems = [];

		changes.forEach(function(c)
		{
			var ref = letter + c.sheetRow;
			var re = new RegExp('<c\\b(?=[^>]*\\br="' + ref + '")([^>]*?)(?:/>|>([\\s\\S]*?)</c>)');
			var m = re.exec(xml);

			if (m == null || /<f[\s>\/]/.test(m[2] || ''))
			{
				problems.push(ref);

				return;
			}

			var style = (/\ss="[^"]*"/.exec(m[1]) || [''])[0];
			var cell = (typeof c.value === 'number') ?
				'<c r="' + ref + '"' + style + '><v>' + c.value + '</v></c>' :
				'<c r="' + ref + '"' + style + ' t="inlineStr"><is><t>' + escXml(c.value) + '</t></is></c>';
			xml = xml.substring(0, m.index) + cell + xml.substring(m.index + m[0].length);
		});

		if (problems.length > 0)
		{
			throw new Error('These stream-number cells are formulas or couldn’t be found, so the workbook was left as it is: ' +
				problems.join(', ') + '. Type plain stream numbers in them, or renumber the drawing only.');
		}

		var replace = {};
		replace[sheetPath] = te.encode(xml);

		// Ask Excel to recalculate on open, so formulas that use the stream numbers update
		var wbXml = td.decode(await x.zip.readBytes('xl/workbook.xml'));
		var wbNew = wbXml.replace(/<calcPr\b([^>]*?)(\/?)>/, function(all, attrs, close)
		{
			return /fullCalcOnLoad=/.test(attrs) ? all : '<calcPr' + attrs + ' fullCalcOnLoad="1"' + close + '>';
		});

		if (wbNew != wbXml)
		{
			replace['xl/workbook.xml'] = te.encode(wbNew);
		}

		return rebuildZip(x.zip, replace);
	}

	var cellText = function(c) { return String(c != null ? c : '').trim(); };
	var filledCount = function(row) { return (row || []).filter(function(c) { return cellText(c) != ''; }).length; };

	// Whether a sheet has a column called key in its first rows (where a header would be)
	function hasHeaderCell(grid, key)
	{
		for (var i = 0; i < Math.min(grid.length, 50); i++)
		{
			if ((grid[i] || []).some(function(c) { return cellText(c) == key; })) return true;
		}

		return false;
	}

	// The header row: the row with the linked key column (keyHint, e.g. "Stream") if there is one; else the
	// first row with a short "Stream…" or "Tag…" cell; else the first row with at least two filled cells.
	// Title and note rows above the header are skipped.
	function headerIndex(grid, keyHint)
	{
		var i, n = Math.min(grid.length, 50);

		if (keyHint)
		{
			for (i = 0; i < n; i++)
			{
				if (filledCount(grid[i]) >= 2 && (grid[i] || []).some(function(c) { return cellText(c) == keyHint; })) return i;
			}
		}

		for (i = 0; i < n; i++)
		{
			if (filledCount(grid[i]) >= 2 && (grid[i] || []).some(function(c) { var t = cellText(c); return t.length <= 24 && /^(stream|tag)\b/i.test(t); })) return i;
		}

		for (i = 0; i < grid.length; i++)
		{
			if (filledCount(grid[i]) >= 2) return i;
		}

		return -1;
	}

	// Turns the rows under the header into objects. Keeps a list of formula cells that have no saved
	// result (noResult), since they read as blank.
	function gridToTable(grid, keyHint)
	{
		var h = headerIndex(grid, keyHint);

		if (h < 0)
		{
			throw new Error('No header row found. The sheet needs a row of column names, such as Stream, Mass flow, Temperature.');
		}

		var seen = {};
		var columns = grid[h].map(function(c, i)
		{
			var name = cellText(c) || 'Column ' + (i + 1);

			while (seen[name]) name += ' (2)';
			seen[name] = true;

			return name;
		});
		var rows = [];

		for (var r = h + 1; r < grid.length; r++)
		{
			var line = grid[r] || [];

			if (line.some(function(c) { return cellText(c) != ''; }))
			{
				var obj = {_row: r + 1};
				columns.forEach(function(c, i) { obj[c] = (line[i] != null) ? line[i] : ''; });
				rows.push(obj);
			}
		}

		var noResult = (grid.noResult || []).filter(function(x) { return x.r > h && columns[x.c] != null; })
			.map(function(x) { return {row: x.r + 1, col: columns[x.c]}; });

		return {columns: columns, rows: rows, noResult: noResult};
	}

	// keyHint: the linked key column ("Stream", "Tag"). With it, a linked sheet that has been renamed is
	// found again by that column (movedFrom: its old name); without it, the sheet is guessed.
	async function readTable(bytes, fileName, sheetName, keyHint)
	{
		if (/\.csv$/i.test(fileName))
		{
			var text = new TextDecoder().decode(bytes).replace(/^﻿/, '');
			var t = gridToTable(parseCSV(text), keyHint);
			t.file = fileName;
			t.sheet = '';
			t.sheets = [];

			return t;
		}

		var x = await openXlsx(bytes);
		var sheet = sheetName, moved = null;

		if (!sheetName || x.sheets.indexOf(sheetName) < 0)
		{
			if (sheetName && keyHint)
			{
				sheet = null;

				for (var i = 0; i < x.sheets.length && sheet == null; i++)
				{
					if (hasHeaderCell(await x.readSheet(x.sheets[i]), keyHint)) sheet = x.sheets[i];
				}

				if (sheet == null)
				{
					throw new Error('the sheet “' + sheetName + '” is no longer in ' + fileName + ', and no other sheet has a “' + keyHint +
						'” column. Open Connect tables to choose the sheet.');
				}

				moved = sheetName;
			}
			else
			{
				sheet = guessSheet(x.sheets);
			}
		}

		var t2 = gridToTable(await x.readSheet(sheet), keyHint);
		t2.file = fileName;
		t2.sheet = sheet;
		t2.sheets = x.sheets;
		t2.movedFrom = moved;

		return t2;
	}

	function guessSheet(names)
	{
		return names.filter(function(n) { return /stream/i.test(n); })[0] || names[0];
	}

	// --- File access: draw.io desktop (paths), Chromium file handles, or a one-time upload ---

	function hasElectron()
	{
		return typeof electron !== 'undefined' && electron != null && typeof electron.request === 'function';
	}

	// Auto-sync needs a file the page can read again later: a desktop path, or a file handle from the
	// File System Access API (Chrome and Edge). Firefox and Safari only give a one-off copy.
	function canWatchFiles()
	{
		return hasElectron() || typeof window.showOpenFilePicker === 'function';
	}

	function electronRequest(msg)
	{
		return new Promise(function(resolve, reject) { electron.request(msg, resolve, reject); });
	}

	function base64ToBytes(b64)
	{
		var bin = atob(b64), out = new Uint8Array(bin.length);

		for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);

		return out;
	}

	async function pickTableFile()
	{
		if (hasElectron())
		{
			var paths = await electronRequest({action: 'showOpenDialog', properties: ['openFile'],
				filters: [{name: 'Spreadsheets', extensions: ['xlsx', 'csv']}]});

			if (paths == null || paths[0] == null)
			{
				return null;
			}

			return {kind: 'path', path: paths[0], name: paths[0].split(/[\\/]/).pop()};
		}

		if (typeof window.showOpenFilePicker === 'function')
		{
			try
			{
				var handles = await window.showOpenFilePicker({types: [{description: 'Spreadsheets',
					accept: {'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'], 'text/csv': ['.csv']}}]});

				return {kind: 'handle', handle: handles[0], name: handles[0].name};
			}
			catch (e)
			{
				if (e.name == 'AbortError')
				{
					return null;
				}
				// Otherwise (e.g. blocked in a frame) fall back to a plain file input
			}
		}

		return new Promise(function(resolve)
		{
			var input = el('input', {type: 'file', accept: '.xlsx,.csv'});
			input.addEventListener('change', function()
			{
				resolve(input.files[0] ? {kind: 'once', file: input.files[0], name: input.files[0].name} : null);
			});
			input.addEventListener('cancel', function() { resolve(null); });
			input.click();
		});
	}

	async function readSource(src)
	{
		if (src.kind == 'path')
		{
			return base64ToBytes(await electronRequest({action: 'readFile', filename: src.path, encoding: 'base64'}));
		}

		var file = (src.kind == 'handle') ? await src.handle.getFile() : src.file;

		return new Uint8Array(await file.arrayBuffer());
	}

	// --- Matching ---

	// A header without its unit, for finding a column whose unit was changed: "Mass flow (t/h)" and
	// "Mass flow (kg/h)" are the same column
	function headerBase(h)
	{
		return String(h || '').replace(/\s*[\(\[][^\(\)\[\]]*(?:\([^\)]*\))?[^\(\)\[\]]*[\)\]]\s*$/, '').replace(/,[^,]*$/, '')
			.replace(/\s+/g, ' ').trim().toLowerCase();
	}

	var STREAM_MAP_KEYS = ['pfdKeyCol', 'pfdFlowCol', 'pfdTempCol', 'pfdPressCol', 'pfdEnthalpyCol', 'pfdPhaseCol', 'pfdDutyCol'];
	var EQ_MAP_KEYS = ['pfdEqKeyCol', 'pfdEqPowerCol', 'pfdEqRxnCol', 'pfdEqDutyCol'];

	// Mapped columns (map[key] = header) that the sheet no longer has are matched again by name
	// without the unit. {updates: {key: header}, renamed: ['old → new'], missing: [header]}.
	// Extra label columns (pfdExtraCols, a list) are matched the same way.
	function rematch(columns, map, keys)
	{
		var out = {updates: {}, renamed: [], missing: []};
		var find = function(old)
		{
			var b = headerBase(old), hits = columns.filter(function(c) { return headerBase(c) == b; });

			return (b != '' && hits.length == 1) ? hits[0] : null;
		};

		keys.forEach(function(k)
		{
			var old = map[k];

			if (old && columns.indexOf(old) < 0)
			{
				var now = find(old);

				if (now != null) { out.updates[k] = now; out.renamed.push('\u201c' + old + '\u201d \u2192 \u201c' + now + '\u201d'); }
				else out.missing.push(old);
			}
		});

		if (keys === STREAM_MAP_KEYS && map.pfdExtraCols != null)
		{
			var list = extraCols(map), changed = false;
			var next = list.map(function(c)
			{
				if (columns.indexOf(c) >= 0) return c;
				var now = find(c);
				if (now != null) { changed = true; out.renamed.push('\u201c' + c + '\u201d \u2192 \u201c' + now + '\u201d'); return now; }
				out.missing.push(c);
				return c;
			});

			if (changed) out.updates.pfdExtraCols = JSON.stringify(next);
		}

		return out;
	}

	function autoMap(cols)
	{
		function find(re, not) { return cols.filter(function(c) { return re.test(c) && !(not && not.test(c)); })[0] || ''; }

		return {
			pfdKeyCol: find(/^\s*(stream|no\.?|#|id)\b/i) || cols[0],
			pfdFlowCol: find(/mass\s*flow/i) || find(/mass|flow|kg\s*\/\s*h|t\s*\/\s*h/i, /enthalp|vol|molar|mol\b/i),
			pfdTempCol: find(/temp|°\s*c|deg/i, /enthalp/i),
			pfdPressCol: find(/press|^\s*p\s*(\(|\[|,|$)/i, /enthalp/i),
			// Duty is only for energy streams kept from older diagrams
			pfdDutyCol: allStreams().some(function(e) { return attr(e, 'kind') == 'energy'; }) ? find(/duty|kw|heat/i, /enthalp/i) : '',
			pfdEnthalpyCol: find(/enthalp|^\s*h\s*(\(|$)/i),
			pfdPhaseCol: find(/phase|state/i)
		};
	}

	function findRow(table, cfg, streamNum)
	{
		var k = keyNorm(streamNum);

		for (var i = 0; i < table.rows.length; i++)
		{
			if (keyNorm(table.rows[i][cfg.pfdKeyCol]) == k)
			{
				return {row: table.rows[i], sheetRow: table.rows[i]._row};
			}
		}

		return null;
	}

	// "F-201", "f201" and "F 201" all name the same unit
	function tagNorm(v)
	{
		return String((v != null) ? v : '').toUpperCase().replace(/[^A-Z0-9]/g, '');
	}

	function autoMapEq(cols)
	{
		function find(re) { return cols.filter(function(c) { return re.test(c); })[0] || ''; }

		return {
			pfdEqKeyCol: find(/^\s*(equipment\s*)?tag\b/i) || find(/tag|^\s*(unit|id)\b/i) || cols[0],
			pfdEqPowerCol: find(/power|^\s*w\s*(\(|$)|electric/i),
			pfdEqRxnCol: find(/reaction|^\s*r\s*(\(|$)|combustion/i),
			pfdEqDutyCol: find(/duty|^\s*q\s*(\(|$)|heat\s*loss/i)
		};
	}

	function guessEqSheet(names)
	{
		return names.filter(function(n) { return /equip|unit|energy/i.test(n) && !/stream/i.test(n); })[0] || '';
	}

	function findEqRow(table, cfg, tag)
	{
		var k = tagNorm(tag);

		for (var i = 0; i < table.rows.length; i++)
		{
			if (k != '' && tagNorm(table.rows[i][cfg.pfdEqKeyCol]) == k)
			{
				return table.rows[i];
			}
		}

		return null;
	}

	// table: leave out mapped columns the sheet doesn't have, so their values are kept, not blanked
	function eqColUnits(cfg, table)
	{
		var out = {};
		ENERGY.forEach(function(e) { out[e.key] = (cfg[e.col] && hasCol(table, cfg[e.col])) ? columnUnit('energy', cfg[e.col], cfg) : null; });

		return out;
	}

	// W, R and Q from a row, in kW
	function eqRowValues(row, cfg, units)
	{
		units = units || eqColUnits(cfg);
		var v = {};
		ENERGY.forEach(function(e) { v[e.key] = colReadable(units, e.key) ? toBase(num(row[cfg[e.col]]), units[e.key]) : null; });

		return v;
	}

	// Copies a unit's W/R/Q from its row. Units with no row keep their typed values.
	function applyRowToEquipment(cell, table, cfg)
	{
		var row = findEqRow(table, cfg, attr(cell, 'tag'));

		if (row == null)
		{
			setAttrs(cell, {eqStatus: 'missing', eqRow: null});

			return false;
		}

		var units = eqColUnits(cfg, table), v = eqRowValues(row, cfg, units), a = {eqStatus: 'linked', eqRow: row._row};

		ENERGY.forEach(function(e)
		{
			if (colReadable(units, e.key)) a[e.attr] = (v[e.key] != null) ? v[e.key] : null;
		});
		setAttrs(cell, a);

		return true;
	}

	function applyEqRowIfLinked(cell)
	{
		if (isEqLinked() && lastEqTable != null)
		{
			applyRowToEquipment(cell, lastEqTable, getCfg());
		}
	}

	function compareEq(table, cfg)
	{
		var units = allEquipment(), matched = [], noRow = [], changes = [], colUnits = eqColUnits(cfg, table);

		units.forEach(function(c)
		{
			var row = findEqRow(table, cfg, attr(c, 'tag'));

			if (row == null)
			{
				noRow.push(c);

				return;
			}

			matched.push(c);
			var v = eqRowValues(row, cfg, colUnits);

			ENERGY.forEach(function(e)
			{
				var cur = num(attr(c, e.attr));

				if (colReadable(colUnits, e.key) && !sameVal(cur, v[e.key]))
				{
					changes.push({cell: c, num: attr(c, 'tag'), old: showQ('energy', cur, cfg), val: showQ('energy', v[e.key], cfg), unit: e.key + ' ' + cfg.pfdHUnit});
				}
			});
		});

		var drawn = {};
		units.forEach(function(c) { drawn[tagNorm(attr(c, 'tag'))] = true; });
		otherPages(function(c) { return c.vertex && role(c) == 'equipment'; }).forEach(function(o) { drawn[tagNorm(attr(o.cell, 'tag'))] = true; });
		var notDrawn = table.rows.filter(function(r) { return tagNorm(r[cfg.pfdEqKeyCol]) != '' && !drawn[tagNorm(r[cfg.pfdEqKeyCol])]; });

		return {matched: matched, noRow: noRow, notDrawn: notDrawn, changes: changes};
	}

	// The stream columns that carry a quantity, with their units: [value key, attribute, quantity, cfg column]
	var STREAM_COLS = [['flow', 'massFlow', 'flow', 'pfdFlowCol'], ['temp', 'temperature', 'temp', 'pfdTempCol'],
		['pressure', 'pressure', 'pressure', 'pfdPressCol'], ['enthalpy', 'enthalpy', 'energy', 'pfdEnthalpyCol'],
		['duty', 'duty', 'energy', 'pfdDutyCol']];

	function hasCol(table, col) { return table == null || table.columns.indexOf(col) >= 0; }

	// Unit of each mapped column; columns whose unit can't be converted, or (given the table) that
	// aren't in the sheet, are left out (null) and their values kept
	function streamColUnits(cfg, table)
	{
		var out = {};
		STREAM_COLS.forEach(function(c) { out[c[0]] = (cfg[c[3]] && hasCol(table, cfg[c[3]])) ? columnUnit(c[2], cfg[c[3]], cfg) : null; });

		return out;
	}

	// Row values in stored units (kg/h, °C, kPa, kW)
	function rowValues(row, cfg, units)
	{
		units = units || streamColUnits(cfg);
		var v = {phase: cfg.pfdPhaseCol ? String(row[cfg.pfdPhaseCol] || '') : null};

		STREAM_COLS.forEach(function(c)
		{
			var cu = units[c[0]];
			v[c[0]] = (cu != null && cu.ok) ? toBase(num(row[cfg[c[3]]]), cu) : null;
		});
		v.gauge = units.pressure != null && units.pressure.ok && !!units.pressure.gauge;

		return v;
	}

	// A mapped column is read only if its unit converts
	function colReadable(units, key)
	{
		return units[key] != null && units[key].ok;
	}

	function applyRowToStream(edge, table, cfg)
	{
		var hit = findRow(table, cfg, attr(edge, 'stream'));

		if (hit == null)
		{
			setAttrs(edge, {tableStatus: 'missing', tableRow: null});

			return false;
		}

		var units = streamColUnits(cfg, table), v = rowValues(hit.row, cfg, units);
		var a = {tableStatus: 'linked', tableRow: hit.sheetRow};

		if (colReadable(units, 'flow')) a.massFlow = (v.flow != null) ? v.flow : '';
		if (colReadable(units, 'temp')) a.temperature = (v.temp != null) ? v.temp : '';
		if (colReadable(units, 'pressure')) { a.pressure = (v.pressure != null) ? v.pressure : ''; a.pressureBasis = v.gauge ? 'g' : null; }
		if (colReadable(units, 'duty')) a.duty = (v.duty != null) ? v.duty : '';
		if (colReadable(units, 'enthalpy') && attr(edge, 'kind') != 'energy') a.enthalpy = (v.enthalpy != null) ? v.enthalpy : '';
		if (cfg.pfdPhaseCol && v.phase) a.phase = v.phase;

		// Extra columns are copied as they are, for the label only
		var cols = extraCols(cfg);

		if (cols.length)
		{
			var ev = {}, was = extraValsOf(edge);
			cols.forEach(function(c)
			{
				// A column missing from the sheet keeps its last value
				if (!hasCol(table, c)) { if (was[c] != null) ev[c] = was[c]; }
				else if (hit.row[c] != null && String(hit.row[c]).trim() != '') ev[c] = hit.row[c];
			});
			a.extraVals = JSON.stringify(ev);
		}

		// Fill an empty description from the table's description column, if it has one
		if (attr(edge, 'description') == '')
		{
			var descCol = Object.keys(hit.row).filter(function(c) { return /^desc/i.test(c); })[0];

			if (descCol != null && String(hit.row[descCol]).trim() != '')
			{
				a.description = String(hit.row[descCol]).trim();
			}
		}

		setAttrs(edge, a);

		return true;
	}

	function compare(table, cfg)
	{
		var streams = allStreams(), matched = [], noRow = [], changes = [], units = streamColUnits(cfg, table);

		streams.forEach(function(e)
		{
			var hit = findRow(table, cfg, attr(e, 'stream'));

			if (hit == null)
			{
				noRow.push(e);

				return;
			}

			matched.push(e);
			var v = rowValues(hit.row, cfg, units);

			STREAM_COLS.forEach(function(c)
			{
				if (!colReadable(units, c[0]) || (c[0] == 'duty') != (attr(e, 'kind') == 'energy'))
				{
					return;
				}

				var cur = num(attr(e, c[1]));

				if (!sameVal(cur, v[c[0]]))
				{
					changes.push({edge: e, num: attr(e, 'stream'), old: showQ(c[2], cur, cfg), val: showQ(c[2], v[c[0]], cfg),
						unit: (c[0] == 'enthalpy' ? 'H ' : c[0] == 'pressure' ? 'P ' : '') + cfg[QTY[c[2]].cfg]});
				}
			});

			var was = extraValsOf(e), shown = function(x) { return (x == null || String(x).trim() == '') ? null : (typeof x === 'number' ? showNum(x) : String(x).trim()); };

			extraCols(cfg).forEach(function(col)
			{
				if (hasCol(table, col) && shown(was[col]) !== shown(hit.row[col]))
				{
					changes.push({edge: e, num: attr(e, 'stream'), old: shown(was[col]), val: shown(hit.row[col]), unit: col});
				}
			});
		});

		var drawn = {};
		streams.forEach(function(e) { drawn[keyNorm(attr(e, 'stream'))] = true; });
		otherPages(isStream).forEach(function(o) { drawn[keyNorm(attr(o.cell, 'stream'))] = true; });
		var notDrawn = table.rows.filter(function(r) { return String(r[cfg.pfdKeyCol]).trim() != '' && !drawn[keyNorm(r[cfg.pfdKeyCol])]; });

		return {matched: matched, noRow: noRow, notDrawn: notDrawn, changes: changes};
	}

	// Writes table values into every stream (and unit, given an equipment table) as one undoable step
	// only: {s: {stream key: true}, e: {tag key: true}} to apply just those rows (the rows this copy of the
	// workbook changed); the other differences are returned as kept. null applies every row.
	function applyTable(table, cfg, eqTable, only)
	{
		var report = compare(table, cfg);
		var eqReport = (eqTable != null) ? compareEq(eqTable, cfg) : null;
		var changed = [], lost = [], found = [], lostUnits = [], foundUnits = [], kept = [];

		if (only != null)
		{
			var mineS = function(c) { return !!only.s[keyNorm(c.num)]; }, mineE = function(c) { return !!only.e[tagNorm(c.num)]; };
			kept = report.changes.filter(function(c) { return !mineS(c); }).concat(eqReport ? eqReport.changes.filter(function(c) { return !mineE(c); }) : []);
			report.changes = report.changes.filter(mineS);
			if (eqReport) eqReport.changes = eqReport.changes.filter(mineE);
		}

		// Linked to missing ("no row any more") and the reverse, for the sync message
		var track = function(c, key, lostList, foundList, fn)
		{
			var was = attr(c, key);
			fn();
			var now = attr(c, key);
			if (was == 'linked' && now == 'missing') lostList.push(c);
			else if (was != 'linked' && now == 'linked') foundList.push(c);
		};

		model.beginUpdate();

		try
		{
			allStreams().forEach(function(e)
			{
				if (only != null && !only.s[keyNorm(attr(e, 'stream'))])
				{
					return;
				}

				var before = attr(e, 'label') + '|' + attr(e, 'tableStatus');
				track(e, 'tableStatus', lost, found, function() { applyRowToStream(e, table, cfg); });

				if (attr(e, 'label') + '|' + attr(e, 'tableStatus') != before ||
					report.changes.some(function(c) { return c.edge === e; }))
				{
					changed.push(e);
				}
			});

			if (eqTable != null)
			{
				allEquipment().forEach(function(c)
				{
					if (only != null && !only.e[tagNorm(attr(c, 'tag'))])
					{
						return;
					}

					track(c, 'eqStatus', lostUnits, foundUnits, function() { applyRowToEquipment(c, eqTable, cfg); });

					if (eqReport.changes.some(function(ch) { return ch.cell === c; }))
					{
						changed.push(c);
					}
				});
			}

			// Only a sync that changed something is a step in the undo history (and a change to the file)
			if (changed.length || lost.length || found.length || lostUnits.length || foundUnits.length)
			{
				setAttrs(model.root, {pfdLastSync: new Date().toISOString()});
			}
		}
		finally
		{
			model.endUpdate();
		}

		return {report: report, eqReport: eqReport, changed: changed, lost: lost, found: found, lostUnits: lostUnits, foundUnits: foundUnits, kept: kept};
	}

	// Mapped columns that won't be read, or are read without a unit in the header
	function unitProblems(cfg, withEq)
	{
		var out = [];
		var add = function(col, cu) { if (cu != null && (!cu.ok || cu.missing)) out.push('\u201c' + col + '\u201d: ' + cu.text); };
		var su = streamColUnits(cfg);
		STREAM_COLS.forEach(function(c) { add(cfg[c[3]], su[c[0]]); });

		if (withEq)
		{
			var eu = eqColUnits(cfg);
			ENERGY.forEach(function(e) { add(cfg[e.col], eu[e.key]); });
		}

		return out;
	}

	var lastWarnings = '';

	// Things in the workbook that are read in a way the student may not expect: text in number columns
	// (read as blank), stream numbers or tags with more than one row (the first is used) and formulas
	// with no saved result (read as blank). Each is a sentence.
	function tableWarnings(table, cfg, eqTable)
	{
		var out = [], text = [], dups = [], noResult = [];

		var check = function(t, keyCol, cols, norm, name)
		{
			if (t == null || !keyCol)
			{
				return;
			}

			var rowsOf = {};

			t.rows.forEach(function(r)
			{
				var raw = cellText(r[keyCol]), k = norm(raw);

				if (k == '')
				{
					return;
				}

				(rowsOf[k] = rowsOf[k] || {raw: raw, rows: []}).rows.push(r._row);
				cols.forEach(function(c)
				{
					var v = cellText(r[c]);

					if (v != '' && num(r[c]) == null) text.push(name + ' ' + raw + ' \u201c' + v + '\u201d in ' + c);
				});
			});

			Object.keys(rowsOf).forEach(function(k)
			{
				var o = rowsOf[k];

				if (o.rows.length > 1) dups.push(name + ' ' + o.raw + ' is in rows ' + o.rows.join(' and ') + ' of ' + (t.sheet || t.file) +
					'; row ' + o.rows[0] + ' is used.');
			});

			(t.noResult || []).forEach(function(x) { if (cols.indexOf(x.col) >= 0) noResult.push((t.sheet || t.file) + ' row ' + x.row + ', ' + x.col); });
		};

		check(table, cfg.pfdKeyCol, STREAM_COLS.map(function(c) { return cfg[c[3]]; }).filter(function(c) { return c && hasCol(table, c); }), keyNorm, 'stream');
		check(eqTable, cfg.pfdEqKeyCol, ENERGY.map(function(e) { return cfg[e.col]; }).filter(function(c) { return c && hasCol(eqTable, c); }), tagNorm, 'unit');

		if (text.length)
		{
			out.push('Not numbers, so read as blank: ' + text.slice(0, 4).join('; ') + (text.length > 4 ? ' and ' + (text.length - 4) + ' more' : '') + '.');
		}

		if (dups.length)
		{
			out.push(dups.slice(0, 3).join(' ').replace(/^stream/, 'Stream').replace(/^unit/, 'Unit') + (dups.length > 3 ? ' (and ' + (dups.length - 3) + ' more)' : ''));
		}

		if (noResult.length)
		{
			out.push((noResult.length == 1 ? 'A formula has' : noResult.length + ' formulas have') + ' no saved result, so ' + (noResult.length == 1 ? 'it reads' : 'they read') +
				' as blank: ' + noResult.slice(0, 3).join('; ') + (noResult.length > 3 ? '; …' : '') + '. Open the workbook in Excel and save it.');
		}

		return out;
	}

	// The sync message. quiet (auto-sync): only what changed, including streams and units that lost or
	// found their row; '' if nothing did. Otherwise the full picture, including every stream with no row.
	function syncSummary(res, quiet)
	{
		var uniq = function(n, i, a) { return a.indexOf(n) == i; };
		var nums = res.report.changes.map(function(c) { return c.num; }).filter(uniq);
		var tags = (res.eqReport != null) ? res.eqReport.changes.map(function(c) { return c.num; }).filter(uniq) : [];
		var lost = (res.lost || []).map(function(e) { return attr(e, 'stream'); });
		var lostU = (res.lostUnits || []).map(function(c) { return attr(c, 'tag'); });
		var found = (res.found || []).map(function(e) { return attr(e, 'stream'); }).concat((res.foundUnits || []).map(function(c) { return attr(c, 'tag'); }));
		var parts = [], msg = [];

		if (nums.length) parts.push('stream' + (nums.length > 1 ? 's ' : ' ') + nums.join(', '));
		if (tags.length) parts.push(tags.join(', '));
		if (parts.length) msg.push('Labels updated for ' + parts.join(' and ') + '.');

		if (lost.length)
		{
			msg.push((lost.length == 1 ? 'Stream ' + lost[0] + ' no longer has a row' : 'Streams ' + lost.join(', ') + ' no longer have rows') +
				' in the workbook, so ' + (lost.length == 1 ? 'it keeps its' : 'they keep their') + ' last values (amber marker).');
		}

		if (lostU.length)
		{
			msg.push(lostU.join(', ') + (lostU.length == 1 ? ' no longer has a row' : ' no longer have rows') +
				' in the equipment table, so ' + (lostU.length == 1 ? 'it keeps its' : 'they keep their') + ' last values.');
		}

		if (found.length) msg.push('Now linked: ' + found.join(', ') + '.');

		if (!quiet)
		{
			if (msg.length == 0) msg.push('Labels are up to date.');

			var noRow = res.report.noRow.filter(function(e) { return (res.lost || []).indexOf(e) < 0; });
			var noEq = (res.eqReport != null) ? res.eqReport.noRow.filter(function(c) { return (res.lostUnits || []).indexOf(c) < 0; }) : [];

			if (noRow.length) msg.push('No row for stream ' + noRow.map(function(e) { return attr(e, 'stream'); }).join(', ') + '.');
			if (noEq.length) msg.push('No equipment row for ' + noEq.map(function(c) { return attr(c, 'tag'); }).join(', ') + '.');
		}

		return msg.join(' ');
	}

	// The equipment table is another sheet of the stream workbook, or a file of its own
	function eqSameFile(cfg)
	{
		return cfg.pfdEqFile == cfg.pfdTableFile && !/\.csv$/i.test(cfg.pfdEqFile);
	}

	// How to read a linked file now: the saved desktop path, a file handle from this
	// session, or (in browsers that can't re-read files) asking for the file again
	async function sourceFor(current, name, path)
	{
		if (current == null && path && hasElectron())
		{
			return {kind: 'path', path: path, name: name};
		}

		if (current != null && current.kind != 'once')
		{
			return current;
		}

		// A file picker only opens straight after a click. Past that (e.g. the second file of a sync
		// that reads two), ask for a click first.
		if (navigator.userActivation != null && !navigator.userActivation.isActive)
		{
			return await pickAfterClick(name);
		}

		toast('Choose ' + name + ' again to sync. This browser can’t re-read a file on its own.');

		return await pickTableFile();
	}

	function pickAfterClick(name)
	{
		return new Promise(function(resolve)
		{
			var done = function(v) { if (resolve != null) { var r = resolve; resolve = null; r(v); } };

			showDialog('Choose ' + name, null, el('div', {class: 'pfd-msg'}, ['To finish the sync, choose ' + name +
				'. The browser only lets PFD Tools read a file you pick yourself.']),
				[button('Cancel', function() { ui.hideDialog(); done(null); }),
				button('Choose ' + name + '…', function() { ui.hideDialog(); pickTableFile().then(done); }, true)], 420, 190);
		});
	}

	async function readEqTable(cfg, bytes)
	{
		var t;

		if (eqSameFile(cfg))
		{
			t = await readTable(bytes, tableSource.name, cfg.pfdEqSheet, cfg.pfdEqKeyCol);
		}
		else
		{
			var src = await sourceFor(eqSource, cfg.pfdEqFile, cfg.pfdEqPath);

			if (src == null)
			{
				return null;
			}

			eqSource = src;
			t = await readTable(await readSource(src), src.name, cfg.pfdEqSheet, cfg.pfdEqKeyCol);
		}

		if (t.movedFrom != null)
		{
			setCfg({pfdEqSheet: t.sheet});
			cfg.pfdEqSheet = t.sheet;
		}

		t.rematch = rematch(t.columns, cfg, EQ_MAP_KEYS);

		if (Object.keys(t.rematch.updates).length)
		{
			setCfg(t.rematch.updates);
			Object.assign(cfg, t.rematch.updates);
		}

		if (t.columns.indexOf(cfg.pfdEqKeyCol) < 0)
		{
			throw new Error('the column “' + cfg.pfdEqKeyCol + '” is no longer in the equipment table. Open Connect tables to match columns again.');
		}

		return t;
	}

	// --- Renumbering and other students' copies ---
	// Renumber streams rewrites only the workbook copy of the student who ran it. Every renumbering is
	// recorded on the pages (pfdRenumbers: the last 10, each {id, at, map: [[old, new]…]}), and each
	// computer remembers which one it last synced after (gen, in its remembered rows). A copy last synced
	// before a renumbering may still have the old numbers; its rows would then land on the wrong streams,
	// so the sync stops and asks.

	function renumberHistory(root)
	{
		try { var a = JSON.parse(attr(root || model.root, 'pfdRenumbers') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
	}

	function currentGen()
	{
		var h = renumberHistory();

		return h.length ? h[h.length - 1].id : '';
	}

	// Records a renumbering on every page (plan: renumberPlan's entries)
	function recordRenumber(plan)
	{
		var entry = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(),
			map: plan.map(function(p) { return [keyNorm(p.old), keyNorm(p.next)]; })};
		var pages = isMultiPage() ? pageList() : [ui.currentPage];

		pages.forEach(function(p)
		{
			var current = (p == null || p === ui.currentPage), root = current ? model.root : pageRoot(p);

			if (root == null)
			{
				return;
			}

			var v = JSON.stringify(renumberHistory(root).concat([entry]).slice(-10));

			if (current) setAttrs(model.root, {pfdRenumbers: v});
			else setAttrsOnPage(p, root, {pfdRenumbers: v});
		});
	}

	// Old number -> new number across the renumberings from index start to the latest. Numbers that a
	// later renumbering gave to streams drawn after an earlier one are added as they were.
	function composedMap(hist, start)
	{
		var out = null;

		hist.slice(start).forEach(function(h)
		{
			var m = {};
			h.map.forEach(function(p) { m[p[0]] = p[1]; });

			if (out == null)
			{
				out = m;

				return;
			}

			var next = {};
			Object.keys(out).forEach(function(k) { next[k] = (m[out[k]] != null) ? m[out[k]] : out[k]; });
			Object.keys(m).forEach(function(k) { if (next[k] == null) next[k] = m[k]; });
			out = next;
		});

		return out || {};
	}

	// How many of the copy's rows match the diagram's streams (by description or values) when its numbers
	// are read through map (null: read as they are)
	function numberingScore(table, cfg, map)
	{
		var byKey = {};
		allStreams().concat(otherPages(isStream).map(function(o) { return o.cell; })).forEach(function(e) { byKey[keyNorm(attr(e, 'stream'))] = e; });
		var units = streamColUnits(cfg, table), descCol = table.columns.filter(function(c) { return /^desc/i.test(c); })[0];
		var score = 0;

		table.rows.forEach(function(r)
		{
			var k = keyNorm(r[cfg.pfdKeyCol]), e = byKey[(map != null && map[k] != null) ? map[k] : k];

			if (k == '' || e == null)
			{
				return;
			}

			var desc = descCol ? cellText(r[descCol]).toLowerCase() : '';
			var v = rowValues(r, cfg, units), vals = [[v.flow, 'massFlow'], [v.temp, 'temperature'], [v.enthalpy, 'enthalpy']];
			var valuesMatch = vals.some(function(x) { return x[0] != null; }) && vals.every(function(x) { return sameVal(x[0], num(attr(e, x[1]))); });

			if ((desc != '' && desc == attr(e, 'description').trim().toLowerCase()) || valuesMatch) score++;
		});

		return score;
	}

	// Which numbering the copy most likely has: {start: index of the first renumbering it hasn't had, or
	// -1 if it has them all, map, old: whether it looks out of date}
	function guessNumbering(table, cfg, hist, since)
	{
		var starts = (since != null) ? [since] : hist.map(function(h, i) { return i; });
		var best = {start: -1, map: null, score: numberingScore(table, cfg, null)};

		starts.forEach(function(i)
		{
			var m = composedMap(hist, i), sc = numberingScore(table, cfg, m);

			if (sc > best.score) best = {start: i, map: m, score: sc};
		});

		// Nothing to tell them apart: assume the copy is as old as this computer's last sync says
		if (best.start < 0 && since != null && since < hist.length && numberingScore(table, cfg, composedMap(hist, since)) == best.score)
		{
			best = {start: since, map: composedMap(hist, since), score: best.score, unsure: true};
		}

		best.old = best.start >= 0;

		return best;
	}

	// Asks whether the copy has the new numbers. Resolves 'update', 'current' or null (cancelled).
	function askNumbering(hist, guess, file, map, undone)
	{
		return new Promise(function(resolve)
		{
			var done = function(v) { if (resolve != null) { var r = resolve; resolve = null; ui.hideDialog(); r(v); } };
			var last = hist[hist.length - 1];
			var pairs = Object.keys(map).filter(function(k) { return map[k] != k; });
			var when = new Date(last.at).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
			var update = button('Update my copy’s numbers', function() { done('update'); }, guess.old);
			var keep = button('My copy has the new numbers', function() { done('current'); }, !guess.old);

			showDialog(undone ? 'Stream numbers changed back' : 'Streams were renumbered', null, el('div', {class: 'pfd-form'}, [
				el('div', {class: 'pfd-msg'}, [(undone ? 'A renumbering was undone' : 'The streams were renumbered on ' + when) +
					', after this computer last synced from your copy of ' + file + '. ' +
					(guess.unsure ? 'Your copy may still have the old numbers.' : guess.old ? 'Your copy looks like it still has the old numbers.' :
					'Your copy looks like it already has the new numbers.')]),
				el('div', {class: 'pfd-msg pfd-hint'}, ['Changes: ' + pairs.slice(0, 8).map(function(k) { return k + ' → ' + map[k]; }).join(', ') +
					(pairs.length > 8 ? ', …' : '') + '.']),
				el('div', {class: 'pfd-msg pfd-hint'}, ['Update my copy’s numbers changes only the Stream column of your copy, as Renumber streams does. ' +
					(canWrite(tableSource) ? 'It saves over the file; close it in Excel first.' : 'This browser downloads an updated copy; replace your workbook with it.')]),
				el('div', {class: 'pfd-msg pfd-hint'}, ['Nothing is synced until you choose.'])]),
				[button('Cancel', function() { done(null); }), keep, update], 520, 380);
		});
	}

	// Renumbers the copy's Stream column through map and saves it (or downloads it). Returns the new bytes.
	async function updateCopyNumbers(bytes, table, cfg, map)
	{
		var entries = Object.keys(map).map(function(k) { return {old: k, next: map[k]}; });
		var tp = tablePlan(table, cfg.pfdKeyCol, entries);
		var updated = await rewriteKeys(bytes, table.file, table.sheet, cfg.pfdKeyCol, table.columns, tp.changes);
		var src = tableSource;

		if (canWrite(src) && (typeof src.handle.requestPermission !== 'function' || await src.handle.requestPermission({mode: 'readwrite'}) == 'granted'))
		{
			var w = await src.handle.createWritable();
			await w.write(updated);
			await w.close();
		}
		else
		{
			downloadBytes(updated, table.file);
			toast('Downloaded an updated copy of ' + table.file + '. Replace your workbook with it.');
		}

		return updated;
	}

	// What this computer remembers of its copy, renamed to the new numbers
	function remapSnap(cfg, map)
	{
		var all = loadSnaps(), id = snapId(cfg), snap = all[id];

		if (snap != null)
		{
			var s = {};
			Object.keys(snap.s || {}).forEach(function(k) { s[(map[k] != null) ? map[k] : k] = snap.s[k]; });
			snap.s = s;
			snap.gen = currentGen();
			var hist = renumberHistory();
			snap.genEntry = hist.length ? hist[hist.length - 1] : null;

			try { localStorage.setItem(SNAP_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
		}
	}

	var numberingToldFor = '';

	// --- Which rows this computer's copy changed ---
	// Each student may sync from their own copy of the workbook. Each computer remembers what it last read
	// from its copy (in this browser's storage, for each diagram page), and a sync applies only the rows
	// that copy has changed since: added, edited or deleted. Rows it hasn't changed are left as the diagram
	// has them, so a groupmate's newer values aren't replaced by an older copy's.

	var SNAP_KEY = '.pfd-tools-sync-rows';

	function snapId(cfg)
	{
		var f = (typeof ui.getCurrentFile === 'function') ? ui.getCurrentFile() : null;
		var fid = (f != null && typeof f.getHash === 'function' && f.getHash()) || (f != null && typeof f.getTitle === 'function' && f.getTitle()) || '';

		return [fid, (ui.currentPage != null) ? ui.currentPage.getId() : '', cfg.pfdTableFile].join('|');
	}

	function loadSnaps()
	{
		try { return JSON.parse(localStorage.getItem(SNAP_KEY) || '{}') || {}; } catch (e) { return {}; }
	}

	// What each row holds, in stored units, so a header's unit change isn't taken for an edit
	function rowSigs(t, cfg, eq)
	{
		var out = {};

		if (t == null)
		{
			return out;
		}

		if (!eq)
		{
			var units = streamColUnits(cfg, t), cols = extraCols(cfg);

			t.rows.forEach(function(r)
			{
				var k = keyNorm(r[cfg.pfdKeyCol]);

				if (k != '' && out[k] == null)
				{
					var v = rowValues(r, cfg, units);
					out[k] = JSON.stringify([v.flow, v.temp, v.pressure, v.gauge, v.enthalpy, v.duty, v.phase,
						cols.map(function(c) { return hasCol(t, c) ? cellText(r[c]) : null; })]);
				}
			});
		}
		else
		{
			var eu = eqColUnits(cfg, t);

			t.rows.forEach(function(r)
			{
				var k = tagNorm(r[cfg.pfdEqKeyCol]);

				if (k != '' && out[k] == null)
				{
					var v = eqRowValues(r, cfg, eu);
					out[k] = JSON.stringify([v.W, v.R, v.Q]);
				}
			});
		}

		return out;
	}

	function saveSnap(cfg, table, eqTable)
	{
		var all = loadSnaps(), id = snapId(cfg);
		var hist = renumberHistory();
		all[id] = {t: Date.now(), gen: currentGen(), genEntry: hist.length ? hist[hist.length - 1] : null, s: rowSigs(table, cfg, false), e: (eqTable != null) ? rowSigs(eqTable, cfg, true) : ((all[id] && all[id].e) || {})};
		Object.keys(all).sort(function(a, b) { return all[b].t - all[a].t; }).slice(60).forEach(function(k) { delete all[k]; });

		try { localStorage.setItem(SNAP_KEY, JSON.stringify(all)); } catch (e) { /* storage full or blocked: every row counts as changed */ }
	}

	// The rows this copy changed since this computer last read it, as applyTable's "only"; null if it
	// hasn't read this workbook for this page before
	function changedRows(cfg, table, eqTable)
	{
		var snap = loadSnaps()[snapId(cfg)];

		if (snap == null)
		{
			return null;
		}

		var diff = function(now, was)
		{
			var out = {};
			Object.keys(now).forEach(function(k) { if (now[k] !== was[k]) out[k] = true; });
			Object.keys(was).forEach(function(k) { if (now[k] == null) out[k] = true; });

			return out;
		};

		return {s: diff(rowSigs(table, cfg, false), snap.s || {}), e: (eqTable != null) ? diff(rowSigs(eqTable, cfg, true), snap.e || {}) : {}};
	}

	var lastKept = '', keptChosen = '';

	// Rows the diagram has other values for, which this copy hasn't changed since this computer last read
	// it. Sync now asks which to keep.
	// first: this computer hasn't synced this page from a copy before, so it can't tell which rows were changed
	function askAboutKept(kept, table, eqTable, file, sig, first)
	{
		var shown = kept.slice(0, 12).map(function(c)
		{
			return el('li', {}, [el('b', {}, [/^\d/.test(c.num) ? 'Stream ' + c.num : c.num]), ' ' + (c.unit || '') + ': diagram ',
				el('b', {}, [c.old || 'blank']), ', your copy ', el('b', {}, [c.val || 'blank'])]);
		});

		showDialog('Your copy of ' + file + ' differs from the diagram', null, el('div', {class: 'pfd-form'}, [
			el('div', {class: 'pfd-msg'}, [first ? 'These values on the diagram don\u2019t match your copy of the workbook. This computer hasn\u2019t synced ' +
				'this diagram before, so PFD Tools can\u2019t tell whether they\u2019re your changes or newer values a groupmate synced from their copy.' :
				'These values on the diagram don\u2019t match your copy of the workbook, and you haven\u2019t changed those rows ' +
				'since you last synced. They may be newer values a groupmate synced from their copy.']),
			el('ul', {class: 'pfd-changes'}, shown.concat(kept.length > 12 ? [el('li', {}, ['and ' + (kept.length - 12) + ' more'])] : [])),
			el('div', {class: 'pfd-msg pfd-hint'}, ['Keeping the diagram\u2019s values leaves your copy as it is; copy those values into it when you can. ' +
				'Rows you change in your copy are always applied. Use my copy applies every row of your copy, including rows a groupmate deleted.'])]),
			[button('Use my copy', function()
			{
				ui.hideDialog();
				var res = applyTable(table, getCfg(), eqTable);
				toast(syncSummary(res, false));
				flash(res.changed);
			}), button('Keep the diagram\u2019s values', function() { ui.hideDialog(); keptChosen = sig; }, true)], 520, 440);
	}

	async function syncNow(quiet)
	{
		var cfg = getCfg();

		if (!isLinked())
		{
			openConnectDialog();

			return;
		}

		var src = await sourceFor(tableSource, cfg.pfdTableFile, cfg.pfdTablePath);

		if (src == null)
		{
			return;
		}

		tableSource = src;

		try
		{
			var bytes = await readSource(tableSource);
			var table = await readTable(bytes, tableSource.name, cfg.pfdTableSheet, cfg.pfdKeyCol);
			lastTable = table;
			var movedSheets = [];

			// A renamed stream sheet, found again by its Stream column
			if (table.movedFrom != null)
			{
				movedSheets.push('\u201c' + table.movedFrom + '\u201d is now \u201c' + table.sheet + '\u201d');
				setCfg({pfdTableSheet: table.sheet});
				cfg = getCfg();
			}

			// A header whose unit was changed ("Mass flow (t/h)") is the same column under a new name
			var rm = rematch(table.columns, cfg, STREAM_MAP_KEYS);

			if (Object.keys(rm.updates).length)
			{
				setCfg(rm.updates);
				cfg = getCfg();
			}

			if (table.columns.indexOf(cfg.pfdKeyCol) < 0)
			{
				toast('The column “' + cfg.pfdKeyCol + '” is no longer in ' + table.file + '. Open Connect tables to match columns again.');

				return;
			}

			if (tableSource.name != cfg.pfdTableFile)
			{
				var renamed = {pfdTableFile: tableSource.name};

				if (isEqLinked(cfg) && eqSameFile(cfg))
				{
					renamed.pfdEqFile = tableSource.name;
				}

				setCfg(renamed);
				cfg = getCfg();
			}

			var eqTable = null;

			if (isEqLinked(cfg))
			{
				var eqSheetWas = cfg.pfdEqSheet;
				eqTable = await readEqTable(cfg, bytes);

				if (eqTable == null)
				{
					return;
				}

				if (eqTable.movedFrom != null)
				{
					movedSheets.push('\u201c' + eqSheetWas + '\u201d is now \u201c' + eqTable.sheet + '\u201d');
				}

				lastEqTable = eqTable;
			}

			// A renumbering since this computer last synced: its copy may still have the old numbers
			var hist = renumberHistory(), snapNow = loadSnaps()[snapId(getCfg())];

			if ((snapNow == null) ? hist.length > 0 : (snapNow.gen || '') != currentGen())
			{
				var genAt = (snapNow != null && snapNow.gen) ? hist.map(function(h) { return h.id; }).indexOf(snapNow.gen) : -1;
				var sinceIdx = (snapNow == null || (snapNow.gen && genAt < 0)) ? null : genAt + 1;
				var undone = false;

				// The renumbering this computer last synced after is no longer on the diagram (it was undone): the
				// copy has its numbers, so going back means reversing it, then any renumbering made since
				if (snapNow != null && snapNow.gen && genAt < 0 && snapNow.genEntry != null && snapNow.genEntry.id == snapNow.gen)
				{
					var back = {id: 'undo', at: new Date().toISOString(), map: snapNow.genEntry.map.map(function(p) { return [p[1], p[0]]; })};
					hist = [back].concat(hist.filter(function(h) { return h.at > snapNow.genEntry.at; }));
					sinceIdx = 0;
					undone = true;
				}

				if (quiet)
				{
					if (numberingToldFor != currentGen())
					{
						numberingToldFor = currentGen();
						toast('The streams were renumbered after this computer last synced, so your copy of ' + table.file +
							' may still have the old numbers. Nothing was synced: use Sync now to check it.');
					}

					return;
				}

				var guess = guessNumbering(table, getCfg(), hist, sinceIdx);
				var nmap = (guess.map != null) ? guess.map : composedMap(hist, (sinceIdx != null) ? sinceIdx : 0);
				var choice = await askNumbering(hist, guess, table.file, nmap, undone);

				if (choice == null)
				{
					return;
				}

				if (choice == 'update')
				{
					bytes = await updateCopyNumbers(bytes, table, getCfg(), nmap);
					table = await readTable(bytes, tableSource.name, getCfg().pfdTableSheet, getCfg().pfdKeyCol);
					lastTable = table;

					if (eqTable != null && eqSameFile(getCfg()))
					{
						eqTable = await readEqTable(getCfg(), bytes);
						lastEqTable = eqTable;
					}
				}

				remapSnap(getCfg(), nmap);
			}

			// Only the rows this copy changed. A first sync on this computer (nothing remembered yet) applies
			// everything when it's automatic, and asks about the differences when the student asked for it.
			var only = changedRows(getCfg(), table, eqTable), firstHere = only == null;
			var res = applyTable(table, getCfg(), eqTable, (only == null && quiet) ? null : (only || {s: {}, e: {}}));
			saveSnap(getCfg(), table, eqTable);

			// After the diagram is reopened, the first sync is what gets the file back: watch it again
			if (getCfg().pfdAutoSync == '1' && watching.length == 0 && tableSource.kind != 'once' && canWatchFiles())
			{
				startWatching();
			}

			var problems = unitProblems(getCfg(), eqTable != null).filter(function(p) { return p.indexOf('isn\u2019t read') >= 0; });
			var renamedCols = rm.renamed.concat((eqTable != null && eqTable.rematch) ? eqTable.rematch.renamed : []);
			var missingCols = rm.missing.concat((eqTable != null && eqTable.rematch) ? eqTable.rematch.missing : []);
			var q = function(list) { return list.map(function(c) { return '\u201c' + c + '\u201d'; }).join(', '); };
			var warnings = tableWarnings(table, getCfg(), eqTable), warnSig = warnings.join('|');
			var extra = (movedSheets.length ? ' Reading renamed sheet' + (movedSheets.length > 1 ? 's: ' : ': ') + movedSheets.join(', ') + '.' : '') +
				(renamedCols.length ? ' Reading renamed column' + (renamedCols.length > 1 ? 's ' : ' ') + renamedCols.join(', ') + '.' : '') +
				(missingCols.length ? ' Not in the workbook any more, so their values were left as they were: ' + q(missingCols) +
					'. Open Connect tables to choose those columns.' : '') +
				(problems.length ? ' Not read: ' + problems.join(' ') : '') +
				// Auto-sync repeats these only when they change; Sync now always shows them
				((warnings.length && (!quiet || warnSig != lastWarnings)) ? ' Check the workbook: ' + warnings.join(' ') : '');
			lastWarnings = warnSig;
			var msg = syncSummary(res, quiet);
			var keptSig = res.kept.map(function(c) { return c.num + c.unit + c.val; }).join('|');

			// Auto-sync mentions them when they change; Sync now asks, unless the student already chose to keep these
			if (res.kept.length && ((quiet && keptSig != lastKept) || (!quiet && keptSig == keptChosen)))
			{
				var keptNames = res.kept.map(function(c) { return c.num; }).filter(function(n, i, a) { return a.indexOf(n) == i; });
				extra += ' Kept the diagram\u2019s values for ' + keptNames.join(', ') + ': your copy differs but you haven\u2019t changed ' +
					(keptNames.length == 1 ? 'that row' : 'those rows') + ' since your last sync. Use Sync now to choose.';
			}

			lastKept = keptSig;

			if (msg != '' || extra != '')
			{
				toast(((msg != '') ? msg : 'Labels are up to date.') + extra);
			}

			flash(res.changed);

			if (res.kept.length && !quiet && keptSig != keptChosen)
			{
				askAboutKept(res.kept, table, eqTable, table.file, keptSig, firstHere);
			}
		}
		catch (e)
		{
			toast('Couldn’t read the linked spreadsheet: ' + e.message);
		}
	}

	// --- Auto-sync when the spreadsheet is saved ---

	var watching = [];

	async function startWatching()
	{
		await stopWatching();

		if (getCfg().pfdAutoSync != '1' || tableSource == null)
		{
			return;
		}

		var debounce = null;
		var onChange = function()
		{
			clearTimeout(debounce);
			debounce = setTimeout(function() { syncNow(true); }, 600);
		};

		await watchSource(tableSource, onChange);

		if (isEqLinked() && !eqSameFile(getCfg()) && eqSource != null)
		{
			await watchSource(eqSource, onChange);
		}
	}

	async function watchSource(src, onChange)
	{
		if (src.kind == 'path' && hasElectron())
		{
			try
			{
				var path = src.path;
				await electronRequest({action: 'watchFile', path: path, listener: function(curr, prev)
				{
					if (curr != null && prev != null && curr.mtimeMs != prev.mtimeMs) onChange();
				}});
				watching.push({kind: 'path', path: path});
			}
			catch (e)
			{
				toast('Auto-sync isn’t available here. Use Sync now after saving the spreadsheet.');
			}
		}
		else if (src.kind == 'handle')
		{
			var handle = src.handle, last = (await handle.getFile()).lastModified;
			var timer = setInterval(async function()
			{
				try
				{
					var m = (await handle.getFile()).lastModified;

					if (m != last)
					{
						last = m;
						onChange();
					}
				}
				catch (e)
				{
					// File moved or permission revoked; stop quietly
					stopWatching();
				}
			}, 2000);
			watching.push({kind: 'timer', timer: timer});
		}
	}

	async function stopWatching()
	{
		var list = watching;
		watching = [];

		for (var i = 0; i < list.length; i++)
		{
			var w = list[i];

			if (w.kind == 'timer')
			{
				clearInterval(w.timer);
			}
			else if (w.kind == 'path')
			{
				try { await electronRequest({action: 'unwatchFile', path: w.path}); } catch (e) { /* ignore */ }
			}
		}
	}

	// --- Connect dialog ---

	function openConnectDialog()
	{
		var cfg = getCfg();
		var ctx = {step: 1, source: null, table: null, map: null, err: '',
			eq: {on: false, sameFile: true, source: null, table: null, map: null, err: ''}};

		if (isLinked() && lastTable != null)
		{
			ctx.table = lastTable;
			ctx.source = tableSource;
			ctx.map = {pfdKeyCol: cfg.pfdKeyCol, pfdFlowCol: cfg.pfdFlowCol, pfdTempCol: cfg.pfdTempCol,
				pfdDutyCol: cfg.pfdDutyCol, pfdEnthalpyCol: cfg.pfdEnthalpyCol, pfdPhaseCol: cfg.pfdPhaseCol, pfdPressCol: cfg.pfdPressCol,
				pfdExtraCols: extraCols(cfg)};

			if (isEqLinked(cfg) && lastEqTable != null)
			{
				ctx.eq = {on: true, sameFile: eqSameFile(cfg), source: eqSameFile(cfg) ? tableSource : eqSource, table: lastEqTable, err: '',
					map: {pfdEqKeyCol: cfg.pfdEqKeyCol, pfdEqPowerCol: cfg.pfdEqPowerCol, pfdEqRxnCol: cfg.pfdEqRxnCol, pfdEqDutyCol: cfg.pfdEqDutyCol}};
			}

			// Saved column choices the sheet no longer has: match them again by name without the unit, or
			// clear them, so each box shows what will actually be read
			var fixMap = function(map, columns, keys, guess)
			{
				var rm = rematch(columns, map, keys);
				Object.keys(rm.updates).forEach(function(k) { map[k] = (k == 'pfdExtraCols') ? JSON.parse(rm.updates[k]) : rm.updates[k]; });
				keys.forEach(function(k) { if (map[k] && columns.indexOf(map[k]) < 0) map[k] = (k == keys[0]) ? guess[k] : ''; });
				if (map.pfdExtraCols != null) map.pfdExtraCols = extraCols(map).filter(function(c) { return columns.indexOf(c) >= 0; });
			};

			fixMap(ctx.map, ctx.table.columns, STREAM_MAP_KEYS, autoMap(ctx.table.columns));

			if (ctx.eq.on && ctx.eq.table != null)
			{
				fixMap(ctx.eq.map, ctx.eq.table.columns, EQ_MAP_KEYS, autoMapEq(ctx.eq.table.columns));
			}
		}

		var STEPS = ['Choose spreadsheet', 'Stream columns', 'Equipment table', 'Review and link'];
		var steps = el('div', {class: 'pfd-steps'});
		var body = el('div');
		var foot = el('span', {class: 'pfd-left'});
		var backBtn = button('Back', function() { ctx.step--; render(); });
		var nextBtn = button('Next', function() { ctx.step++; render(); }, true);
		var linkBtn = button('Link and update labels', link, true);

		// Reads the equipment table from a sheet of the stream workbook, or from its own file
		async function loadEq(source, sheet, sameFile)
		{
			var eq = ctx.eq;

			try
			{
				var bytes = await readSource(source);
				var t = await readTable(bytes, source.name, sheet);

				// A separate workbook: start on the sheet that looks like an equipment list
				if (sheet == null && t.sheets.length > 1 && guessEqSheet(t.sheets) && guessEqSheet(t.sheets) != t.sheet)
				{
					t = await readTable(bytes, source.name, guessEqSheet(t.sheets));
				}

				eq.source = source;
				eq.sameFile = sameFile;
				eq.table = t;
				eq.map = autoMapEq(t.columns);
				eq.err = '';
			}
			catch (e)
			{
				eq.err = e.message;
				eq.table = null;
			}
		}

		async function choose()
		{
			try
			{
				var src = await pickTableFile();

				if (src == null)
				{
					return;
				}

				ctx.source = src;
				ctx.err = '';
				ctx.table = await readTable(await readSource(src), src.name, null);
				ctx.map = autoMap(ctx.table.columns);
				ctx.eq = {on: false, sameFile: true, source: null, table: null, map: null, err: ''};

				// Most groups keep equipment energy on another sheet of the same workbook
				var eqSheet = guessEqSheet(ctx.table.sheets);

				if (eqSheet)
				{
					ctx.eq.on = true;
					await loadEq(src, eqSheet, true);
				}
			}
			catch (e)
			{
				ctx.err = e.message;
				ctx.table = null;
			}

			render();
		}

		async function changeSheet(name)
		{
			try
			{
				ctx.table = await readTable(await readSource(ctx.source), ctx.source.name, name);
				ctx.map = autoMap(ctx.table.columns);
				ctx.err = '';
			}
			catch (e)
			{
				ctx.err = e.message;
			}

			render();
		}

		function chips(list, warn)
		{
			return el('div', {class: 'pfd-chips'}, list.length ? list.map(function(t) { return el('span', {class: 'pfd-chip' + (warn ? ' pfd-w' : '')}, [t]); }) :
				[el('span', {class: 'pfd-hint'}, ['none'])]);
		}

		function preview(table, used)
		{
			var cols = table.columns;

			return el('div', {class: 'pfd-table'}, [el('table', {}, [
				el('thead', {}, [el('tr', {}, cols.map(function(c) { return el('th', {class: used[c] ? 'pfd-map' : ''}, [c]); }))]),
				el('tbody', {}, table.rows.slice(0, 6).map(function(r)
				{
					return el('tr', {}, cols.map(function(c) { return el('td', {class: used[c] ? 'pfd-map' : ''}, [String(r[c])]); }));
				}))])]);
		}

		function mapGrid(table, map, defs)
		{
			var opts = function(none) { return (none ? [{value: '', label: '(not used)'}] : []).concat(table.columns.map(function(c) { return {value: c, label: c}; })); };
			var grid = el('div', {class: 'pfd-row2'});

			// d: [cfg key, label, optional, quantity]. A quantity column shows the unit read from its header.
			defs.forEach(function(d)
			{
				var s = select('pfd-map-' + d[0], opts(d[2]), map[d[0]]);
				s.addEventListener('change', function() { map[d[0]] = s.value; render(); });
				var info = null;

				if (d[3] != null && map[d[0]])
				{
					var cu = columnUnit(d[3], map[d[0]], getCfg());
					info = el('div', {class: 'pfd-msg ' + (!cu.ok ? 'pfd-err' : cu.missing ? 'pfd-warn' : 'pfd-hint')},
						[cu.ok && !cu.missing ? 'Unit: ' + cu.text : cu.text]);
				}

				grid.appendChild(field(d[1], s, info));
			});

			var used = {};
			Object.keys(map).forEach(function(k) { if (map[k]) used[map[k]] = true; });

			return {grid: grid, used: used};
		}

		function mergedCfg()
		{
			return Object.assign({}, getCfg(), ctx.map, ctx.eq.map || {});
		}

		function eqReady()
		{
			return !ctx.eq.on || (ctx.eq.table != null && !!ctx.eq.map.pfdEqKeyCol);
		}

		function render()
		{
			steps.innerHTML = '';
			STEPS.forEach(function(s, i)
			{
				steps.appendChild(el('span', {class: ctx.step == i + 1 ? 'pfd-on' : ''}, [(i + 1) + '. ' + s]));
			});
			body.innerHTML = '';
			backBtn.style.display = ctx.step > 1 ? '' : 'none';
			nextBtn.style.display = ctx.step < STEPS.length ? '' : 'none';
			linkBtn.style.display = ctx.step == STEPS.length ? '' : 'none';
			nextBtn.disabled = ctx.table == null || (ctx.step == 2 && !ctx.map.pfdKeyCol) || (ctx.step == 3 && !eqReady());
			foot.textContent = ctx.table ? ctx.table.file + (ctx.table.sheet ? ' › ' + ctx.table.sheet : '') +
				((ctx.step >= 3 && ctx.eq.on && ctx.eq.table) ? ' + ' + (ctx.eq.sameFile ? ctx.eq.table.sheet : ctx.eq.table.file) : '') : '';

			if (ctx.step == 1)
			{
				var info = [];

				if (ctx.table != null)
				{
					info.push(el('div', {}, ['Loaded ', el('b', {}, [ctx.table.file]), ': ' + ctx.table.rows.length + ' rows, ' + ctx.table.columns.length + ' columns.']));

					if (ctx.table.sheets.length > 1)
					{
						var sheetSel = select('pfd-sheet', ctx.table.sheets.map(function(s) { return {value: s, label: s}; }), ctx.table.sheet);
						sheetSel.addEventListener('change', function() { changeSheet(sheetSel.value); });
						info.push(field('Stream sheet', sheetSel));
					}
				}

				put(body, el('div', {class: 'pfd-form'}, [
					el('div', {class: 'pfd-msg pfd-hint'}, ['Use the workbook where the group keeps its stream calculations. ' +
						'It needs one row per stream and a column with the stream number. Excel (.xlsx) and CSV both work. ' +
						'An equipment sheet in the same workbook can be linked in step 3.']),
					el('div', {}, [button(ctx.table ? 'Choose a different file…' : 'Choose spreadsheet…', choose, ctx.table == null)]),
					ctx.err ? el('div', {class: 'pfd-msg pfd-err'}, [ctx.err]) : null,
					info,
					hasElectron() ? el('div', {class: 'pfd-msg pfd-hint'}, ['The file’s location is saved in this diagram, so Sync works after you reopen it.']) :
						el('div', {class: 'pfd-msg pfd-hint'}, [typeof window.showOpenFilePicker === 'function' ?
							'This browser can re-read the file while this diagram stays open.' :
							'This browser can’t re-read files, so you’ll choose the file again each time you sync.'])]));
			}
			else if (ctx.step == 2)
			{
				var m = mapGrid(ctx.table, ctx.map, [['pfdKeyCol', 'Stream number column', false], ['pfdFlowCol', 'Mass flow', true, 'flow'],
					['pfdTempCol', 'Temperature', true, 'temp'], ['pfdPressCol', 'Pressure', true, 'pressure'],
					['pfdEnthalpyCol', 'Enthalpy (ref. ' + getCfg().pfdHRef + ' \u00b0C)', true, 'energy'],
					['pfdPhaseCol', 'Phase', true]].concat(allStreams().some(function(e) { return attr(e, 'kind') == 'energy'; }) ?
					[['pfdDutyCol', 'Duty for energy streams from older diagrams', true, 'energy']] : []));

				// Any other column can be shown on stream labels as it is, e.g. O2 (vol%) or Gas flow (Nm3/h)
				var mapped = ['pfdKeyCol', 'pfdFlowCol', 'pfdTempCol', 'pfdPressCol', 'pfdEnthalpyCol', 'pfdPhaseCol', 'pfdDutyCol']
					.map(function(k) { return ctx.map[k]; });
				var extras = extraCols(ctx.map).filter(function(c) { return ctx.table.columns.indexOf(c) >= 0 && mapped.indexOf(c) < 0; });
				ctx.map.pfdExtraCols = extras;
				var candidates = ctx.table.columns.filter(function(c) { return mapped.indexOf(c) < 0 && !/^desc|^notes?$|^from$|^to$/i.test(c.trim()); });
				var extraBox = el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['Also show on stream labels']),
					candidates.length ? el('div', {class: 'pfd-checks'}, candidates.map(function(c, i)
					{
						var box = el('input', {type: 'checkbox', id: 'pfd-extra-' + i, checked: extras.indexOf(c) >= 0});
						box.addEventListener('change', function()
						{
							var list = extraCols(ctx.map).filter(function(x) { return x != c; });
							if (box.checked) list.push(c);
							ctx.map.pfdExtraCols = ctx.table.columns.filter(function(x) { return list.indexOf(x) >= 0; });
							render();
						});

						return el('label', {class: 'pfd-check', for: box.id}, [box, c]);
					})) : el('div', {class: 'pfd-msg pfd-hint'}, ['No other columns.']),
					el('div', {class: 'pfd-msg pfd-hint'}, ['Shown exactly as in the sheet, with the header\u2019s unit, e.g. \u201cO2: 3.1 vol%\u201d. ' +
						'They aren\u2019t converted, so this is the place for volume or molar flows and compositions. ' +
						'Each stream can hide lines it doesn\u2019t need.'])]);

				put(body, el('div', {class: 'pfd-form'}, [m.grid, extraBox,
					el('div', {class: 'pfd-msg pfd-hint'}, ['Stream 8, 08 and S-8 all match the same row. Columns that aren\u2019t matched are ignored. ' +
						'Units are read from the column headers and converted to this page\u2019s units (' + [getCfg().pfdUFlow, getCfg().pfdUTemp,
						getCfg().pfdUPress, getCfg().pfdHUnit].join(', ') + '). Nothing that needs a density or molar mass is converted.']),
					el('span', {class: 'pfd-lbl'}, ['Preview']), preview(ctx.table, m.used)]));
			}
			else if (ctx.step == 3)
			{
				var eq = ctx.eq;
				var onBox = el('input', {type: 'checkbox', id: 'pfd-eq-on', checked: eq.on});
				onBox.addEventListener('change', async function()
				{
					eq.on = onBox.checked;

					if (eq.on && eq.table == null && ctx.table.sheets.length > 1)
					{
						await loadEq(ctx.source, guessEqSheet(ctx.table.sheets) || ctx.table.sheets[0], true);
					}

					render();
				});

				var parts = [el('label', {class: 'pfd-check', for: 'pfd-eq-on'}, [onBox, el('b', {}, ['Link an equipment table'])]),
					el('div', {class: 'pfd-msg pfd-hint'}, ['One row per unit, matched by tag, with columns for power W, reaction heat R and heat duty Q in ' +
						getCfg().pfdHUnit + '. Units with no row keep the values typed on the drawing.'])];

				if (eq.on)
				{
					var where = [];

					// A sheet of the stream workbook, or a sheet of a separate workbook
					var sheetList = eq.sameFile ? ctx.table.sheets : (eq.table ? eq.table.sheets : []);

					if (sheetList.length > 0)
					{
						var eqSel = select('pfd-eq-sheet', sheetList.map(function(n) { return {value: n, label: n}; }), eq.table ? eq.table.sheet : '');
						eqSel.addEventListener('change', async function() { await loadEq(eq.source, eqSel.value, eq.sameFile); render(); });
						where.push(field(eq.sameFile ? 'Sheet in ' + ctx.table.file : 'Sheet in ' + eq.table.file, eqSel));
					}
					else if (eq.table != null)
					{
						where.push(el('div', {}, ['File: ', el('b', {}, [eq.table.file])]));
					}

					where.push(el('div', {}, [button(eq.sameFile ? 'Use a separate file…' : 'Choose a different file…', async function()
					{
						var src = await pickTableFile();

						if (src != null)
						{
							await loadEq(src, null, false);
							render();
						}
					}), (!eq.sameFile && ctx.table.sheets.length > 0) ? button('Use a sheet in ' + ctx.table.file, async function()
					{
						await loadEq(ctx.source, guessEqSheet(ctx.table.sheets) || ctx.table.sheets[0], true);
						render();
					}) : null]));

					parts.push(el('div', {class: 'pfd-box'}, where));

					if (eq.err)
					{
						parts.push(el('div', {class: 'pfd-msg pfd-err'}, [eq.err]));
					}

					if (eq.table != null)
					{
						var defs = [['pfdEqKeyCol', 'Tag column', false]].concat(ENERGY.map(function(e)
						{
							return [e.col, [e.name + ' ' + e.key, tipIcon(e.key)], true, 'energy'];
						}));
						var em = mapGrid(eq.table, eq.map, defs);
						var rep = compareEq(eq.table, mergedCfg());

						parts.push(em.grid, el('span', {class: 'pfd-lbl'}, ['Preview']), preview(eq.table, em.used),
							el('div', {}, [el('b', {}, [rep.matched.length + ' of ' + allEquipment().length]), ' units on this page have a row.' +
								(rep.matched.length == 0 && eq.table.rows.length ? ' Check that the tag column is right.' : '')]));
					}
				}

				put(body, el('div', {class: 'pfd-form'}, parts));
			}
			else
			{
				var mc = mergedCfg();
				var srep = compare(ctx.table, mc);
				var erep = ctx.eq.on ? compareEq(ctx.eq.table, mc) : null;
				var changes = srep.changes.concat(erep ? erep.changes : []);
				var problems = unitProblems(mc, ctx.eq.on).concat(tableWarnings(ctx.table, mc, ctx.eq.on ? ctx.eq.table : null));
				var review = [problems.length ? el('div', {class: 'pfd-box pfd-missing'}, problems.map(function(p) { return el('div', {}, [p]); })) : null,
					el('div', {}, [el('b', {style: 'font-size:18px'}, [srep.matched.length + ' of ' + allStreams().length]), ' streams on this page have a matching row.']),
					el('div', {class: 'pfd-row2'}, [
						el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Streams with no row']),
							chips(srep.noRow.map(function(e) { return attr(e, 'stream'); }), true),
							el('div', {class: 'pfd-msg pfd-hint'}, ['These keep their typed values and get an amber marker.'])]),
						el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Stream rows not drawn']),
							chips(srep.notDrawn.map(function(r) { return String(r[ctx.map.pfdKeyCol]); }), false),
							el('div', {class: 'pfd-msg pfd-hint'}, ['Add a stream with that number to use these rows.'])])])];

				if (erep != null)
				{
					review.push(
						el('div', {}, [el('b', {style: 'font-size:18px'}, [erep.matched.length + ' of ' + allEquipment().length]), ' units on this page have a matching row.']),
						el('div', {class: 'pfd-row2'}, [
							el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Units with no row']),
								chips(erep.noRow.map(function(c) { return attr(c, 'tag'); }), true),
								el('div', {class: 'pfd-msg pfd-hint'}, ['These keep the values typed on the drawing.'])]),
							el('div', {class: 'pfd-field'}, [el('span', {class: 'pfd-lbl'}, ['Equipment rows not drawn']),
								chips(erep.notDrawn.map(function(r) { return String(r[ctx.eq.map.pfdEqKeyCol]); }), false),
								el('div', {class: 'pfd-msg pfd-hint'}, ['Ignored until a unit with that tag is added.'])])]));
				}

				review.push(el('span', {class: 'pfd-lbl'}, ['Label values that will change (' + changes.length + ')']),
					changes.length ? el('ul', {class: 'pfd-changes'}, changes.slice(0, 40).map(function(c)
					{
						return el('li', {}, [c.num.padEnd(7, ' ') + ' ', el('s', {}, [c.old || 'blank']), ' → ', el('b', {}, [c.val || 'blank']), ' ' + c.unit]);
					})) : el('div', {class: 'pfd-hint'}, ['None.']),
					el('div', {class: 'pfd-msg pfd-hint'}, ['Once linked, the spreadsheet is the source of truth: linked values can’t be edited on the drawing.']));

				if (isMultiPage())
				{
					var allBox = el('input', {type: 'checkbox', id: 'pfd-allpages', checked: ctx.allPages !== false});
					allBox.addEventListener('change', function() { ctx.allPages = allBox.checked; });
					review.push(el('label', {class: 'pfd-check', for: 'pfd-allpages'}, [allBox, 'Link all ' + pageList().length +
						' pages of this file to these tables (recommended: stream numbers and tags are shared across pages)']));
				}
				put(body, el('div', {class: 'pfd-form'}, review));
			}
		}

		async function link()
		{
			var src = ctx.source, eq = ctx.eq;
			tableSource = src;
			lastTable = ctx.table;
			lastEqTable = eq.on ? eq.table : null;
			eqSource = (eq.on && !eq.sameFile) ? eq.source : null;

			var values = Object.assign({}, ctx.map, {pfdExtraCols: JSON.stringify(extraCols(ctx.map)), pfdTableFile: ctx.table.file, pfdTableSheet: ctx.table.sheet || null,
				pfdTablePath: (src.kind == 'path') ? src.path : null, pfdAutoSync: getCfg().pfdAutoSync || '1',
				pfdLinkOnly: (isMultiPage() && ctx.allPages === false) ? '1' : null});

			if (eq.on)
			{
				Object.assign(values, eq.map, {pfdEqFile: eq.sameFile ? ctx.table.file : eq.table.file, pfdEqSheet: eq.table.sheet || null,
					pfdEqPath: (!eq.sameFile && eq.source.kind == 'path') ? eq.source.path : null});
			}
			else
			{
				EQ_LINK_KEYS.forEach(function(k) { values[k] = null; });
			}

			model.beginUpdate();

			try
			{
				setCfg(values);

				if (!eq.on)
				{
					clearEqStatus();
				}
			}
			finally
			{
				model.endUpdate();
			}

			// The other pages use the same tables; each one syncs when it's next opened
			var others = (ctx.allPages !== false) ? linkOtherPages(values) : 0;
			var res = applyTable(ctx.table, getCfg(), lastEqTable);
			saveSnap(getCfg(), ctx.table, lastEqTable);
			ui.hideDialog();
			var linked = allStreams().filter(function(e) { return streamStatus(e) == 'linked'; }).length;
			var units = allEquipment().filter(function(c) { return attr(c, 'eqStatus') == 'linked'; }).length;
			toast('Linked ' + linked + ' of ' + allStreams().length + ' streams' + (eq.on ? ' and ' + units + ' of ' + allEquipment().length + ' units' : '') +
				' to ' + ctx.table.file + '.' + (others ? (others == 1 ? ' The other page uses it too and syncs' : ' The other ' + others + ' pages use it too and sync') + ' when opened.' : ''));
			flash(res.changed);
			startWatching();
		}

		render();
		showDialog(isLinked() ? 'Linked tables' : 'Connect tables',
			'Link streams to rows of a stream table by number, and units to rows of an equipment table by tag.',
			el('div', {}, [steps, body]), [foot, button('Cancel', function() { ui.hideDialog(); }), backBtn, nextBtn, linkBtn], 680, 600);
	}

	// Copies this page's link settings to the file's other pages
	function linkOtherPages(values)
	{
		var n = 0;

		pageList().forEach(function(p)
		{
			var r = (p === ui.currentPage) ? null : pageRoot(p);

			if (r != null)
			{
				setAttrsOnPage(p, r, values);
				n++;
			}
		});

		return n;
	}

	function clearEqStatus()
	{
		allEquipment().forEach(function(c) { setAttrs(c, {eqStatus: null, eqRow: null}); });
	}

	// Disconnects both tables
	function disconnectTable()
	{
		stopWatching();
		tableSource = null;
		lastTable = null;
		eqSource = null;
		lastEqTable = null;
		model.beginUpdate();

		try
		{
			// Streams and units keep their last synced numbers as ordinary typed values
			allStreams().forEach(function(e) { setAttrs(e, {tableStatus: null, tableRow: null}); });
			clearEqStatus();
			var clear = {};
			// Keep the page's label and energy settings; clear only the links
			CFG_KEYS.forEach(function(k) { if (DISPLAY_KEYS.indexOf(k) < 0) clear[k] = null; });
			var file = getCfg().pfdTableFile;
			setAttrs(model.root, clear);

			// Other pages linked to the same workbook are disconnected too
			pageList().forEach(function(p)
			{
				var r = (p === ui.currentPage) ? null : pageRoot(p);

				if (r != null && attr(r, 'pfdTableFile') == file)
				{
					setAttrsOnPage(p, r, clear);
					cellsUnder(r, function(c) { return isStream(c) || role(c) == 'equipment'; }).forEach(function(c)
					{
						setAttrsOnPage(p, c, {tableStatus: null, tableRow: null, eqStatus: null, eqRow: null});
					});
				}
			});
		}
		finally
		{
			model.endUpdate();
		}

		toast('Disconnected. Labels keep the last synced values and can be edited again.');
	}

	// Keeps the stream table, drops only the equipment table
	function disconnectEquipment()
	{
		eqSource = null;
		lastEqTable = null;
		model.beginUpdate();

		try
		{
			clearEqStatus();
			var clear = {};
			EQ_LINK_KEYS.forEach(function(k) { clear[k] = null; });
			setAttrs(model.root, clear);
		}
		finally
		{
			model.endUpdate();
		}

		startWatching();
		toast('Equipment table disconnected. W, R and Q stay on each unit and can be edited there.');
	}

	// ---------------------------------------------------------------------------------
	// Units and labels: display units, rounding, reference temperature and what labels show
	// ---------------------------------------------------------------------------------

	function openEnergySettings()
	{
		var cfg = getCfg();
		var refIn = el('input', {id: 'pfd-href', class: 'pfd-mono', inputmode: 'decimal', value: cfg.pfdHRef});
		var msg = el('div', {class: 'pfd-msg'});
		var DECS = [{value: 'auto', label: 'Auto'}, {value: '0', label: '0 decimals'}, {value: '1', label: '1 decimal'},
			{value: '2', label: '2 decimals'}, {value: '3', label: '3 decimals'}];
		var QROWS = [['flow', 'Mass flow'], ['temp', 'Temperature'], ['pressure', 'Pressure'], ['energy', 'Energy (H, W, R, Q)']];
		var unitSels = {}, decSels = {};
		var grid = el('div', {class: 'pfd-ugrid'}, [el('span', {class: 'pfd-lbl'}, ['Quantity']), el('span', {class: 'pfd-lbl'}, ['Unit']),
			el('span', {class: 'pfd-lbl'}, ['Rounding'])]);

		QROWS.forEach(function(r)
		{
			var Q = QTY[r[0]];
			unitSels[r[0]] = select('pfd-u-' + r[0], Q.display.map(function(u) { return {value: u, label: u}; }), cfg[Q.cfg]);
			decSels[r[0]] = select('pfd-d-' + r[0], DECS, cfg[Q.dec]);
			unitSels[r[0]].setAttribute('aria-label', r[1] + ' unit');
			decSels[r[0]].setAttribute('aria-label', r[1] + ' rounding');
			put(grid, el('span', {}, [r[1]]), unitSels[r[0]], decSels[r[0]]);
		});

		var ST = [['F', 'Mass flow'], ['T', 'Temperature'], ['P', 'Pressure'], ['H', 'Enthalpy']];
		var stBoxes = ST.map(function(t) { return el('input', {type: 'checkbox', id: 'pfd-st-' + t[0], checked: cfg.pfdStShow.indexOf(t[0]) >= 0}); });
		// Extra columns from the stream table; unticking one stops it being read
		var xCols = extraCols(cfg);
		var xBoxes = xCols.map(function(c, i) { return el('input', {type: 'checkbox', id: 'pfd-stx-' + i, checked: true}); });
		var showBoxes = ENERGY.map(function(e)
		{
			return el('input', {type: 'checkbox', id: 'pfd-show-' + e.key, checked: cfg.pfdEqShow.indexOf(e.key) >= 0});
		});
		var zeroBox = el('input', {type: 'checkbox', id: 'pfd-hidezero', checked: cfg.pfdEqHideZero == '1'});
		var layoutSel = select('pfd-eqlayout', [{value: 'stack', label: 'Stacked, one value per line'}, {value: 'line', label: 'One line under the tag'}], cfg.pfdEqLayout);
		var ok = button('Apply', function()
		{
			if (num(refIn.value) == null)
			{
				setMsg(msg, {level: 'err', text: 'Enter the reference temperature as a number, e.g. 25.'});

				return;
			}

			var values = {pfdHRef: String(num(refIn.value)), pfdUnitsV: '2',
				pfdStShow: ST.filter(function(t, i) { return stBoxes[i].checked; }).map(function(t) { return t[0]; }).join('') || '-',
				pfdExtraCols: JSON.stringify(xCols.filter(function(c, i) { return xBoxes[i].checked; })),
				pfdEqShow: ENERGY.filter(function(e, i) { return showBoxes[i].checked; }).map(function(e) { return e.key; }).join('') || '-',
				pfdEqHideZero: zeroBox.checked ? '1' : '0', pfdEqLayout: layoutSel.value};

			QROWS.forEach(function(r)
			{
				values[QTY[r[0]].cfg] = unitSels[r[0]].value;
				values[QTY[r[0]].dec] = decSels[r[0]].value;
			});

			setCfg(values);
			ui.hideDialog();
			toast('Labels now show ' + QROWS.map(function(r) { return unitSels[r[0]].value; }).join(', ') + '.');
		}, true);

		var check = function(box, kids) { return el('label', {class: 'pfd-check', for: box.id}, [box].concat(kids)); };

		showDialog('Units and labels', 'Applies to this page.', el('div', {class: 'pfd-form'}, [
			el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['Units on the drawing']), grid,
				el('div', {class: 'pfd-msg pfd-hint'}, ['The spreadsheet can use other units. Put the unit in each column header, ' +
					'e.g. “Mass flow (t/h)”, “Temperature (K)” or “Pressure (bar g)”, and values are converted when they sync.'])]),
			field(['Enthalpy reference temperature (°C)', tipIcon('H')], refIn, msg),
			el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['On stream labels'])].concat(
				[el('div', {class: 'pfd-checks'}, ST.map(function(t, i) { return check(stBoxes[i], [t[1]]); })
					.concat(xCols.map(function(c, i) { return check(xBoxes[i], [c]); }))),
				el('div', {class: 'pfd-msg pfd-hint'}, [xCols.length ? 'The last ' + (xCols.length > 1 ? xCols.length + ' are extra columns' : 'one is an extra column') +
					' from the stream table; add more under Connect tables. ' : 'Extra stream-table columns can be added under Connect tables. ',
					'A stream can choose its own lines in its edit dialog.'])])),
			el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['On equipment labels'])].concat(
				[el('div', {class: 'pfd-checks'}, ENERGY.map(function(e, i) { return check(showBoxes[i], [el('b', {class: 'pfd-mono'}, [e.key]), e.name, tipIcon(e.key)]); }))],
				[check(zeroBox, ['Hide values that are zero or blank']), field('Layout', layoutSel),
				el('div', {class: 'pfd-msg pfd-hint'}, ['A unit can override this in its properties: show all of its values, or only the tag.'])])),
			el('fieldset', {class: 'pfd-energy'}, [el('legend', {}, ['Sign convention']),
				el('ul', {class: 'pfd-conv'}, ENERGY.map(function(e)
				{
					return el('li', {}, [el('b', {}, [e.key]), e.name + ': ' + tipText(e.key, cfg)[2].toLowerCase()]);
				}))])]),
			[button('Cancel', function() { ui.hideDialog(); }), ok], 500, 660);
	}

	// ---------------------------------------------------------------------------------
	// Generate workbook: a stream table and an equipment table for everything on the page,
	// laid out the way Connect tables expects, so students can sketch first and calculate later
	// ---------------------------------------------------------------------------------

	var WB_STREAM_SHEET = 'Stream Table', WB_EQ_SHEET = 'Equipment energy', WB_ABOUT_SHEET = 'About';

	// Streams in number order: 1, 2, … then Q1, Q2, …
	function sortedStreams()
	{
		function rank(e)
		{
			var k = keyNorm(attr(e, 'stream')), m = /^Q(\d+)$/.exec(k);

			return /^\d+$/.test(k) ? [0, parseInt(k, 10), k] : m ? [1, parseInt(m[1], 10), k] : [2, 0, k];
		}

		// Every page's streams; the two halves of a continued stream make one row, from the
		// first half's source to the second half's destination
		var all = allStreams().map(function(e) { return {edge: e, page: ui.currentPage}; }).concat(otherPages(isStream));
		var rows = [], byNum = {};

		all.forEach(function(o)
		{
			var k = keyNorm(attr(o.cell || o.edge, 'stream')), e = o.cell || o.edge;
			var leaving = isOffpage(e.target), arriving = isOffpage(e.source), prev = byNum[k];

			if (prev != null && ((leaving && prev.arriving) || (arriving && prev.leaving)))
			{
				var cur = {edge: e, page: o.page}, was = {edge: prev.edge, page: prev.pages[0]};
				var first = leaving ? cur : was, second = leaving ? was : cur;
				prev.edge = first.edge;
				prev.from = first.edge.source;
				prev.to = second.edge.target;
				prev.pages = [first.page, second.page];
				prev.leaving = prev.arriving = false;

				return;
			}

			byNum[k] = {edge: e, from: e.source, to: e.target, pages: [o.page], leaving: leaving, arriving: arriving};
			rows.push(byNum[k]);
		});

		return rows.sort(function(a, b)
		{
			var ra = rank(a.edge), rb = rank(b.edge);

			return (ra[0] - rb[0]) || (ra[1] - rb[1]) || ra[2].localeCompare(rb[2]);
		});
	}

	// Rows for each sheet: {style, cells: [value | {v, s}]} where s is a cellXfs index
	function workbookSheets(cfg, title)
	{
		// Headers name the page's units, and values are written in them
		var unit = cfg.pfdHUnit, IN = 4, multi = isMultiPage();
		var srows = sortedStreams(), streams = srows.map(function(r) { return r.edge; });
		var hasEnergy = streams.some(function(e) { return attr(e, 'kind') == 'energy'; });
		var withP = streams.filter(function(e) { return num(attr(e, 'pressure')) != null; });
		// Gauge and absolute pressures can't share a column without assuming the atmospheric pressure
		var gaugeCol = withP.length > 0 && withP.every(function(e) { return attr(e, 'pressureBasis') == 'g'; });
		var sHead = ['Stream'].concat(multi ? ['Page'] : [], ['Description', 'From', 'To', 'Phase', 'Mass flow (' + cfg.pfdUFlow + ')', 'Temperature (' + cfg.pfdUTemp + ')',
			'Pressure (' + cfg.pfdUPress + (gaugeCol ? ' g' : '') + ')', 'Enthalpy (' + unit + ')'], hasEnergy ? ['Duty (' + unit + ')'] : [], ['Notes']);
		var sRows = srows.map(function(r)
		{
			var e = r.edge;
			var n = attr(e, 'stream'), energy = attr(e, 'kind') == 'energy';
			var val = function(a, qty) { var v = toDisplay(qty, num(attr(e, a)), cfg); return {v: (v != null) ? +v.toPrecision(10) : '', s: IN}; };
			var blank = {v: '', s: 0};
			var pOk = (attr(e, 'pressureBasis') == 'g') == gaugeCol;
			var note = (!pOk && num(attr(e, 'pressure')) != null) ? 'Pressure ' + showQ('pressure', num(attr(e, 'pressure')), cfg) + ' ' + cfg.pfdUPress + ' gauge' : '';

			return [/^\d+$/.test(n) ? parseInt(n, 10) : n].concat(multi ? [r.pages.map(pageName).join(' \u2192 ')] : [],
				[attr(e, 'description'), r.from ? nodeShort(r.from) : '', r.to ? nodeShort(r.to) : '',
				energy ? '' : attr(e, 'phase')],
				[ energy ? blank : val('massFlow', 'flow'), energy ? blank : val('temperature', 'temp'),
				(energy || !pOk) ? (energy ? blank : {v: '', s: IN}) : val('pressure', 'pressure'), energy ? blank : val('enthalpy', 'energy')],
				hasEnergy ? [energy ? val('duty', 'energy') : blank] : [], [note]);
		});

		// Units in area order (SH-101, K-103, F-201…), then by tag
		var tagNum = function(c) { var m = /(\d+)\s*$/.exec(attr(c, 'tag')); return m ? parseInt(m[1], 10) : 1e9; };
		var unitPage = new Map();
		allEquipment().forEach(function(c) { unitPage.set(c, ui.currentPage); });
		otherPages(function(c) { return c.vertex && role(c) == 'equipment'; }).forEach(function(o) { unitPage.set(o.cell, o.page); });
		var units = Array.from(unitPage.keys()).sort(function(a, b)
		{
			return (tagNum(a) - tagNum(b)) || tagNorm(attr(a, 'tag')).localeCompare(tagNorm(attr(b, 'tag')));
		});
		var eHead = ['Tag', 'Equipment', 'Area'].concat(multi ? ['Page'] : [], ENERGY.map(function(e) { return e.name + ' ' + e.key + ' (' + unit + ')'; }), ['Notes']);
		var eRows = units.map(function(c)
		{
			return [attr(c, 'tag'), attr(c, 'name'), num(attr(c, 'area')) || ''].concat(multi ? [pageName(unitPage.get(c))] : [], ENERGY.map(function(e)
			{
				var v = toDisplay('energy', num(attr(c, e.attr)), cfg);

				return {v: (v != null) ? +v.toPrecision(10) : '', s: IN};
			}), ['']);
		});

		var ref = cfg.pfdHRef + ' °C';

		return [
			{name: WB_STREAM_SHEET, widths: [9].concat(multi ? [16] : [], [30, 18, 18, 12, 16, 16, 15, 16], hasEnergy ? [12] : [], [30]),
				rows: [[{v: title + ': stream table', s: 2}],
					[{v: 'Enthalpy relative to ' + ref + '. Fill in the shaded cells and save; the diagram updates from this sheet.', s: 3}],
					sHead.map(function(h) { return {v: h, s: 1}; })].concat(sRows)},
			{name: WB_EQ_SHEET, widths: [10, 28, 8].concat(multi ? [16] : [], [18, 22, 20, 36]),
				rows: [[{v: title + ': equipment energy', s: 2}],
					[{v: 'W + into the unit. R + exothermic (at ' + ref + '). Q + into the unit, − out. Units: ' + unit + '.', s: 3}],
					eHead.map(function(h) { return {v: h, s: 1}; })].concat(eRows)},
			{name: WB_ABOUT_SHEET, widths: [26, 90],
				rows: [[{v: 'About this workbook', s: 2}],
					['Made by', 'PFD Tools ' + PFD_VERSION + ' from the diagram “' + title + '”. Linked sheets: ' + WB_STREAM_SHEET + ' and ' + WB_EQ_SHEET + '.'],
					['How to use', 'Do your calculations anywhere in this workbook (other sheets are fine) and put the results in the shaded cells. ' +
						'Save, then use Sync now in draw.io' + (canWatchFiles() ? ' (or let auto-sync do it when you save).' : '.')],
					['Keep', 'The header rows and the Stream and Tag columns: they are how rows are matched to the diagram. You can add columns; ' +
						'they are ignored. Don’t rename the two sheets.'],
					['From / To', 'Copied from the diagram when this workbook was made. They are not updated afterwards.'],
					['Reference temperature', ref],
					['Units', 'Each value column says its unit in the header. You can change a header to another unit, e.g. ' +
						'\u201cMass flow (t/h)\u201d, \u201cTemperature (K)\u201d, \u201cPressure (bar g)\u201d or \u201cEnthalpy (MW)\u201d, and enter values in that unit; ' +
						'draw.io converts them. Volume and molar flows aren\u2019t converted: work them out as mass flow here.'],
					['W  ' + ENERGY[0].name, tipText('W', cfg)[1] + ' ' + tipText('W', cfg)[2] + '.'],
					['R  ' + ENERGY[1].name, tipText('R', cfg)[1] + ' ' + tipText('R', cfg)[2] + '.'],
					['Q  ' + ENERGY[2].name, tipText('Q', cfg)[1] + ' ' + tipText('Q', cfg)[2] + '.']]}
		];
	}

	// A small, valid .xlsx: inline strings, a header style, shaded input cells and frozen headers
	async function buildXlsx(sheets)
	{
		var enc = new TextEncoder();
		var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
		var RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
		var PNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
		var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
		var files = {};

		files['[Content_Types].xml'] = head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
			'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
			'<Default Extension="xml" ContentType="application/xml"/>' +
			'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
			'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
			sheets.map(function(s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) +
				'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>';
		files['_rels/.rels'] = head + '<Relationships xmlns="' + PNS + '"><Relationship Id="rId1" Type="' + RNS +
			'/officeDocument" Target="xl/workbook.xml"/></Relationships>';
		files['xl/workbook.xml'] = head + '<workbook xmlns="' + NS + '" xmlns:r="' + RNS + '"><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
			sheets.map(function(s, i) { return '<sheet name="' + escXml(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
			'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
		files['xl/_rels/workbook.xml.rels'] = head + '<Relationships xmlns="' + PNS + '">' +
			sheets.map(function(s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + RNS + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
			'<Relationship Id="rId' + (sheets.length + 1) + '" Type="' + RNS + '/styles" Target="styles.xml"/></Relationships>';

		var font = function(extra) { return '<font>' + extra + '<sz val="11"/><name val="Calibri"/><family val="2"/></font>'; };
		var fill = function(rgb) { return '<fill><patternFill patternType="solid"><fgColor rgb="' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>'; };
		// cellXfs: 0 normal, 1 header, 2 title, 3 note, 4 input (shaded)
		files['xl/styles.xml'] = head + '<styleSheet xmlns="' + NS + '">' +
			'<fonts count="4">' + font('') + font('<b/>') + '<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>' +
			'<font><i/><sz val="10"/><color rgb="FF5B6876"/><name val="Calibri"/><family val="2"/></font></fonts>' +
			'<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('FFE2EAFA') + fill('FFFFF6D5') + '</fills>' +
			'<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
			'<border><left/><right/><top/><bottom style="thin"><color rgb="FF7F8B99"/></bottom><diagonal/></border></borders>' +
			'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
			'<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
			'<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
			'<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
			'<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
			'<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/></cellXfs>' +
			'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

		sheets.forEach(function(s, i)
		{
			var frozen = s.rows.length > 3 || s.name != WB_ABOUT_SHEET;
			var xml = head + '<worksheet xmlns="' + NS + '" xmlns:r="' + RNS + '"><sheetViews><sheetView workbookViewId="0"' + (i == 0 ? ' tabSelected="1"' : '') + '>' +
				((s.name != WB_ABOUT_SHEET && frozen) ? '<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/>' : '') +
				'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>' +
				s.widths.map(function(w, c) { return '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') +
				'</cols><sheetData>';

			s.rows.forEach(function(row, r)
			{
				xml += '<row r="' + (r + 1) + '">';

				row.forEach(function(cell, c)
				{
					var v = (cell != null && typeof cell === 'object') ? cell.v : cell;
					var st = (cell != null && typeof cell === 'object' && cell.s) ? ' s="' + cell.s + '"' : '';
					var a = ' r="' + colLetter(c) + (r + 1) + '"' + st;

					if (v === '' || v == null) xml += st ? '<c' + a + '/>' : '';
					else if (typeof v === 'number') xml += '<c' + a + '><v>' + v + '</v></c>';
					else xml += '<c' + a + ' t="inlineStr"><is><t xml:space="preserve">' + escXml(v) + '</t></is></c>';
				});

				xml += '</row>';
			});

			files['xl/worksheets/sheet' + (i + 1) + '.xml'] = xml + '</sheetData></worksheet>';
		});

		// rebuildZip writes whatever is in "replace", so a list of new entries makes a new zip
		var now = new Date();
		var time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		var date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		var replace = {}, entries = Object.keys(files).map(function(name)
		{
			replace[name] = enc.encode(files[name]);

			return {name: name, nameBytes: enc.encode(name), flags: 0, time: time, date: date, intAttr: 0, extAttr: 0};
		});

		return await rebuildZip({entries: entries}, replace);
	}

	function diagramTitle()
	{
		var f = (typeof ui.getCurrentFile === 'function') ? ui.getCurrentFile() : null;
		var t = (f != null && typeof f.getTitle === 'function') ? f.getTitle() : '';

		return String(t || 'Process').replace(/\.(drawio|xml|png|svg|html)$/i, '').trim() || 'Process';
	}

	// Links the page to a workbook made by Generate workbook. Values match the drawing, so
	// this only sets the link and the markers.
	async function linkGenerated(src, bytes, name)
	{
		var table = await readTable(bytes, name, WB_STREAM_SHEET);
		var eq = await readTable(bytes, name, WB_EQ_SHEET);
		stopWatching();
		tableSource = src;
		lastTable = table;
		eqSource = null;
		lastEqTable = eq;
		var values = Object.assign({pfdPhaseCol: '', pfdDutyCol: '', pfdExtraCols: '[]'}, autoMap(table.columns), autoMapEq(eq.columns), {
			pfdTableFile: name, pfdTableSheet: WB_STREAM_SHEET, pfdTablePath: null, pfdAutoSync: getCfg().pfdAutoSync || '1',
			pfdEqFile: name, pfdEqSheet: WB_EQ_SHEET, pfdEqPath: null});
		setCfg(values);
		// The workbook covers every page, so every page links to it
		linkOtherPages(values);
		var res = applyTable(table, getCfg(), eq);
		saveSnap(getCfg(), table, eq);

		return res;
	}

	function openGenerateWorkbook()
	{
		var cfg = getCfg();
		// Rows cover every page of the file
		var streams = sortedStreams(), units = equipmentEverywhere();
		var nameIn = el('input', {id: 'pfd-wbname', value: diagramTitle().replace(/[\\/:*?"<>|]+/g, '_') + '_tables.xlsx', 'data-focus': true});
		var linkBox = el('input', {type: 'checkbox', id: 'pfd-wblink', checked: true});
		var msg = el('div', {class: 'pfd-msg'});
		var canSave = typeof window.showSaveFilePicker === 'function';
		var gaps = allStreams().filter(function(e) { return checkNum(attr(e, 'stream'), e).level == 'err'; });

		var go = button('Generate', async function()
		{
			var name = nameIn.value.trim().replace(/\.xlsx$/i, '') + '.xlsx';

			if (name == '.xlsx')
			{
				setMsg(msg, {level: 'err', text: 'Enter a file name.'});

				return;
			}

			try
			{
				var bytes = await buildXlsx(workbookSheets(getCfg(), diagramTitle()));
				var src = null;

				if (canSave)
				{
					var handle;

					try
					{
						handle = await window.showSaveFilePicker({suggestedName: name, types: [{description: 'Excel workbook',
							accept: {'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']}}]});
					}
					catch (e)
					{
						if (e.name == 'AbortError') return;
						throw e;
					}

					var w = await handle.createWritable();
					await w.write(bytes);
					await w.close();
					name = handle.name;
					src = {kind: 'handle', handle: handle, name: name};
				}
				else
				{
					downloadBytes(bytes, name);
					src = {kind: 'once', file: new File([bytes], name), name: name};
				}

				ui.hideDialog();

				if (linkBox.checked)
				{
					var res = await linkGenerated(src, bytes, name);
					flash(res.changed);
					startWatching();
					toast((canSave ? 'Saved ' : 'Downloaded ') + name + ' and linked it to ' + (isMultiPage() ? 'every page' : 'this page') + '. Fill in the shaded cells and save; ' +
						(canSave ? 'the diagram updates when you save.' : 'then use Sync now and choose the file.'));
				}
				else
				{
					toast((canSave ? 'Saved ' : 'Downloaded ') + name + '. Link it later with Connect tables.');
				}
			}
			catch (e)
			{
				setMsg(msg, {level: 'err', text: 'Couldn’t make the workbook: ' + e.message});
			}
		}, true);

		var li = function(b, rest) { return el('li', {}, [el('b', {}, [b]), rest]); };

		showDialog('Generate workbook', 'A spreadsheet with a row for every stream and unit on this page, ready for your calculations.',
			el('div', {class: 'pfd-form'}, [
				field('File name', nameIn, msg),
				el('ul', {class: 'pfd-wblist'}, [
					li(WB_STREAM_SHEET + ': ', streams.length + ' rows. Stream, description, from, to, phase, then mass flow, temperature and enthalpy (' +
						cfg.pfdHUnit + ') to fill in.'),
					li(WB_EQ_SHEET + ': ', units.length + ' rows. Tag, name, area, then W, R and Q (' + cfg.pfdHUnit + ') to fill in.'),
					li(WB_ABOUT_SHEET + ': ', 'units, reference temperature (' + cfg.pfdHRef + ' °C) and the sign convention.')]),
				el('div', {class: 'pfd-msg pfd-hint'}, ['Values already on the drawing are copied in; everything else is left blank. ' +
					'Rows are in stream-number order, so renumber first if the numbers are out of order.']),
				gaps.length ? el('div', {class: 'pfd-msg pfd-warn'}, ['Streams ' + gaps.map(function(e) { return attr(e, 'stream'); }).join(', ') +
					' share a number with another stream. Fix them first so each row matches one stream.']) : null,
				el('label', {class: 'pfd-check', for: 'pfd-wblink'}, [linkBox, 'Link this page to the new workbook']),
				isLinked() ? el('div', {class: 'pfd-msg pfd-warn'}, ['This page is linked to ' + cfg.pfdTableFile +
					'. Linking the new workbook replaces that link; the old file isn’t changed.']) : null,
				el('div', {class: 'pfd-msg pfd-hint'}, [canSave ? 'You’ll choose where to save it. Keep it with the diagram, e.g. in your group’s shared folder.' :
					'This browser downloads the file. Move it next to the diagram; each sync will ask you to choose it.'])]),
			[button('Cancel', function() { ui.hideDialog(); }), go], 480, 470);
	}

	// ---------------------------------------------------------------------------------
	// Renumber streams in reading order (upper left to bottom right)
	// ---------------------------------------------------------------------------------

	// Where a stream's number marker sits on the page, in diagram units
	function markerPoint(edge)
	{
		var state = graph.view.getState(getMarker(edge) || edge);

		if (state == null)
		{
			return null;
		}

		var s = graph.view.scale, t = graph.view.translate;

		return {x: state.getCenterX() / s - t.x, y: state.getCenterY() / s - t.y};
	}

	// Rows: top to bottom, left to right within a row. Markers whose heights differ by no more than
	// tol count as one row. Columns: the same with x and y swapped.
	// Where a stream on a page that isn't showing sits: its middle waypoint, else halfway between its ends
	function geoPoint(edge)
	{
		var pts = (edge.geometry && edge.geometry.points) || [];

		if (pts.length)
		{
			return pts[Math.floor(pts.length / 2)];
		}

		var c = function(v) { return (v && v.geometry) ? {x: v.geometry.x + v.geometry.width / 2, y: v.geometry.y + v.geometry.height / 2} : null; };
		var a = c(edge.source), b = c(edge.target);

		return (a && b) ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2} : (a || b || {x: 0, y: 0});
	}

	function readingOrder(edges, mode, tol, pointOf)
	{
		var a = (mode == 'columns') ? 'x' : 'y', b = (mode == 'columns') ? 'y' : 'x';
		var items = edges.map(function(e) { return {edge: e, p: (pointOf || markerPoint)(e) || {x: 0, y: 0}}; });
		items.sort(function(i, j) { return i.p[a] - j.p[a]; });

		var bands = [];

		items.forEach(function(it)
		{
			var band = bands[bands.length - 1];

			if (band != null && it.p[a] - band.start <= tol)
			{
				band.items.push(it);
			}
			else
			{
				bands.push({start: it.p[a], items: [it]});
			}
		});

		return [].concat.apply([], bands.map(function(band)
		{
			return band.items.sort(function(i, j) { return i.p[b] - j.p[b]; }).map(function(it) { return it.edge; });
		}));
	}

	// Material streams become 1, 2, 3…; energy streams Q1, Q2…, each in reading order. In a file with
	// several pages, numbering runs through the pages in order, and a stream arriving through an
	// off-page connector takes the new number of the stream that left through its partner.
	function renumberPlan(mode, tol)
	{
		var plan = [], count = {material: 0, energy: 0}, arriving = [];
		var pages = isMultiPage() ? pageList() : [ui.currentPage || null];

		function number(e, page)
		{
			var kind = (attr(e, 'kind') == 'energy') ? 'energy' : 'material';
			count[kind]++;
			plan.push({edge: e, page: page, old: attr(e, 'stream'), next: (kind == 'energy') ? 'Q' + count[kind] : String(count[kind])});
		}

		pages.forEach(function(p)
		{
			var current = (p == null || p === ui.currentPage);
			var root = current ? model.root : pageRoot(p);
			var streams = current ? allStreams() : (root ? cellsUnder(root, isStream) : []);
			var own = streams.filter(function(e) { return !isOffpage(e.source); });
			arriving = arriving.concat(streams.filter(function(e) { return isOffpage(e.source); }).map(function(e) { return {edge: e, page: p}; }));
			var pointOf = current ? null : geoPoint;

			['material', 'energy'].forEach(function(kind)
			{
				readingOrder(own.filter(function(e) { return (attr(e, 'kind') == 'energy') == (kind == 'energy'); }), mode, tol, pointOf)
					.forEach(function(e) { number(e, p); });
			});
		});

		arriving.forEach(function(a)
		{
			var old = attr(a.edge, 'stream');
			var partner = plan.filter(function(q) { return isOffpage(q.edge.target) && keyNorm(q.old) == keyNorm(old); })[0];

			if (partner != null)
			{
				plan.push({edge: a.edge, page: a.page, old: old, next: partner.next});
			}
			else
			{
				// Arrives from a page with no matching stream: numbered like any other
				number(a.edge, a.page);
			}
		});

		return plan;
	}

	function onThisPage(p) { return p.page == null || p.page === ui.currentPage; }

	// Which stream-number cells change in the table. Rows for streams on the drawing follow their
	// stream. Rows that aren't drawn keep their number unless a drawn stream now uses it; then they
	// move to the next free number after the drawing's.
	function tablePlan(table, keyCol, plan)
	{
		var byOld = {}, used = {}, top = {material: 0, energy: 0};

		plan.forEach(function(p)
		{
			byOld[keyNorm(p.old)] = p.next;
			used[keyNorm(p.next)] = true;
		});

		table.rows.forEach(function(r) { used[keyNorm(r[keyCol])] = used[keyNorm(r[keyCol])] || false; });

		function nextFree(energy)
		{
			var k;

			do
			{
				k = energy ? 'Q' + (++top.energy) : String(++top.material);
			}
			while (used[keyNorm(k)] != null);

			used[keyNorm(k)] = true;

			return k;
		}

		var changes = [], moved = [];

		table.rows.forEach(function(r)
		{
			var raw = r[keyCol], k = keyNorm(raw), next = byOld[k];

			if (k == '')
			{
				return;
			}

			if (next == null && used[k] === true)
			{
				next = nextFree(/^Q/.test(k));
				moved.push({old: String(raw), next: String(formatKey(raw, next))});
			}

			if (next != null && keyNorm(next) != k)
			{
				changes.push({sheetRow: r._row, old: raw, value: formatKey(raw, next)});
			}
		});

		return {changes: changes, moved: moved};
	}

	function downloadBytes(bytes, name)
	{
		var type = /\.csv$/i.test(name) ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
		var a = el('a', {href: URL.createObjectURL(new Blob([bytes], {type: type})), download: name, style: 'display:none'});
		document.body.appendChild(a);
		a.click();
		setTimeout(function() { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 2000);
	}

	function canWrite(src)
	{
		return src != null && src.kind == 'handle' && typeof src.handle.createWritable === 'function';
	}

	function openRenumberDialog()
	{
		if (allStreams().length == 0 && otherPages(isStream).length == 0)
		{
			toast('There are no streams on this page to renumber.');

			return;
		}

		var cfg = getCfg(), linked = isLinked();
		var ctx = {mode: 'rows', tol: 40, updateTable: linked, backup: true, source: null, table: null, err: ''};
		// This computer's copy may still have numbers from before an earlier renumbering
		var staleCopy = linked && renumberHistory().length > 0 && ((loadSnaps()[snapId(cfg)] || {}).gen || '') != currentGen();

		if (linked && tableSource != null && tableSource.kind != 'once')
		{
			ctx.source = tableSource;
		}
		else if (linked && cfg.pfdTablePath && hasElectron())
		{
			ctx.source = {kind: 'path', path: cfg.pfdTablePath, name: cfg.pfdTableFile};
		}

		var body = el('div', {class: 'pfd-form'});
		var okBtn = button('Renumber', apply, true);

		async function loadTable(src)
		{
			try
			{
				ctx.table = await readTable(await readSource(src), src.name, cfg.pfdTableSheet, cfg.pfdKeyCol);
				ctx.source = src;
				ctx.err = '';
			}
			catch (e)
			{
				ctx.err = 'Couldn’t read ' + src.name + ': ' + e.message;
			}

			render();
		}

		async function chooseFile()
		{
			var src = await pickTableFile();

			if (src != null)
			{
				await loadTable(src);
			}
		}

		function render()
		{
			var plan = renumberPlan(ctx.mode, ctx.tol), multi = isMultiPage();
			var changed = plan.filter(function(p) { return p.old != p.next; });
			body.innerHTML = '';

			var modeSel = select('pfd-rn-mode', [{value: 'rows', label: 'Across, then down (rows)'},
				{value: 'columns', label: 'Down, then across (columns)'}], ctx.mode);
			modeSel.addEventListener('change', function() { ctx.mode = modeSel.value; render(); });
			var tolIn = el('input', {id: 'pfd-rn-tol', type: 'number', min: '0', max: '400', step: '10', value: String(ctx.tol)});
			tolIn.addEventListener('change', function() { ctx.tol = Math.max(0, num(tolIn.value) || 0); render(); });

			put(body, el('div', {class: 'pfd-row2'}, [field('Order', modeSel),
				field(ctx.mode == 'rows' ? 'Same row if within (px)' : 'Same column if within (px)', tolIn)]));

			var rows = plan.map(function(p)
			{
				var e = p.edge, same = p.old == p.next;

				return el('tr', {}, [el('td', {class: 'pfd-mono'}, [p.old]), el('td', {}, ['→']),
					el('td', {class: 'pfd-mono'}, [same ? p.next : el('b', {}, [p.next])]),
					multi ? el('td', {}, [pageName(p.page)]) : null,
					el('td', {}, [attr(e, 'description') || '']),
					el('td', {style: 'opacity:.7'}, [nodeShort(e.source) + ' → ' + nodeShort(e.target)])]);
			});

			put(body, 
				el('div', {}, [el('b', {}, [changed.length + ' of ' + plan.length]), changed.length == 1 ? ' stream gets a new number.' : ' streams get a new number.',
					multi ? ' Numbering runs through all ' + pageList().length + ' pages in order; a stream continued on another page keeps one number.' :
					' Numbers follow the diamonds’ positions on the page.']),
				el('div', {class: 'pfd-table', style: 'max-height:220px'}, [el('table', {}, [
					el('thead', {}, [el('tr', {}, [el('th', {}, ['Now']), el('th'), el('th', {}, ['New']), multi ? el('th', {}, ['Page']) : null,
						el('th', {}, ['Description']), el('th', {}, ['From → To'])])]),
					el('tbody', {}, rows)])]));

			var tableChanges = null;

			if (!linked)
			{
				put(body, el('div', {class: 'pfd-msg pfd-hint'}, ['This page isn’t connected to a stream table, so only the drawing changes.']));
			}
			else
			{
				var check = el('input', {type: 'checkbox', id: 'pfd-rn-table', checked: ctx.updateTable});
				check.addEventListener('change', function() { ctx.updateTable = check.checked; render(); });
				var box = el('div', {class: 'pfd-box' + (ctx.updateTable ? '' : ' pfd-missing')}, [
					el('label', {style: 'display:flex;gap:6px;align-items:center;font-weight:600'}, [check, 'Also update the stream numbers in ' + cfg.pfdTableFile])]);

				if (!ctx.updateTable)
				{
					put(box, el('div', {class: 'pfd-msg pfd-warn'}, ['The workbook keeps the old numbers. Sync matches streams to rows by number, ' +
						'so the next sync would give streams the wrong rows’ values. Update the workbook too, or disconnect it first.']));
				}
				else if (ctx.table == null)
				{
					put(box, el('div', {class: 'pfd-msg'}, ['Choose the workbook so its stream numbers can be updated to match.']),
						el('div', {}, [button('Choose ' + cfg.pfdTableFile + '…', chooseFile)]));
				}
				else
				{
					var tp = tablePlan(ctx.table, cfg.pfdKeyCol, plan);
					tableChanges = tp.changes;
					put(box, el('div', {class: 'pfd-msg'}, [tp.changes.length + ' stream-number cell' + (tp.changes.length == 1 ? '' : 's') +
						' in ' + ctx.table.file + (ctx.table.sheet ? ' › ' + ctx.table.sheet : '') + ' will change. Rows stay where they are; only those cells change.']));

					if (tp.moved.length > 0)
					{
						put(box, el('div', {class: 'pfd-msg pfd-hint'}, ['Rows not on the drawing that would clash get new numbers: ' +
							tp.moved.map(function(m) { return m.old + ' → ' + m.next; }).join(', ') + '.']));
					}

					var backup = el('input', {type: 'checkbox', id: 'pfd-rn-backup', checked: ctx.backup});
					backup.addEventListener('change', function() { ctx.backup = backup.checked; });
					put(box, 
						el('div', {class: 'pfd-msg'}, [canWrite(ctx.source) ?
							'The file is saved in place. Close it in Excel first, or Excel may overwrite the change when you next save there.' :
							'This browser can’t save over the file, so an updated copy is downloaded. Replace your workbook with it before the next sync.']),
						el('label', {style: 'display:flex;gap:6px;align-items:center'}, [backup, 'Download a backup of the workbook as it is now']));
				}

				if (ctx.err)
				{
					put(box, el('div', {class: 'pfd-msg pfd-err'}, [ctx.err]));
				}

				if (staleCopy && ctx.updateTable)
				{
					put(box, el('div', {class: 'pfd-msg pfd-err'}, ['The streams were renumbered after this computer last synced from ' + cfg.pfdTableFile +
						', so its numbers may not match the drawing. Use Sync now first; it checks the numbers and can update them.']));
				}

				put(body, box);
			}

			put(body, el('div', {class: 'pfd-msg pfd-hint'}, [multi ? 'Edit › Undo reverses this page only; other pages and the workbook keep their new numbers.' :
				'Edit › Undo reverses the drawing change only, not the workbook.']));
			okBtn.disabled = (changed.length == 0 && !(tableChanges && tableChanges.length)) ||
				(linked && ctx.updateTable && (ctx.table == null || staleCopy));
			okBtn.textContent = (linked && ctx.updateTable) ? 'Renumber drawing and workbook' : 'Renumber';
		}

		async function apply()
		{
			var plan = renumberPlan(ctx.mode, ctx.tol);
			var withTable = linked && ctx.updateTable && ctx.table != null;
			var newTable = null, written = false;

			if (withTable)
			{
				var src = ctx.source, inPlace = canWrite(src);

				try
				{
					// Ask for write access first, while the click still counts as the user's own action
					if (inPlace && typeof src.handle.requestPermission === 'function' &&
						await src.handle.requestPermission({mode: 'readwrite'}) != 'granted')
					{
						inPlace = false;
					}

					// Work from the file as it is now, in case it changed since the dialog opened
					var original = await readSource(src);
					var current = await readTable(original, src.name, cfg.pfdTableSheet, cfg.pfdKeyCol);
					var tp = tablePlan(current, cfg.pfdKeyCol, plan);
					var updated = await rewriteKeys(original, src.name, current.sheet, cfg.pfdKeyCol, current.columns, tp.changes);

					if (ctx.backup)
					{
						downloadBytes(original, src.name.replace(/(\.[^.]+)?$/, ' (before renumbering)$1'));
					}

					if (inPlace)
					{
						var w = await src.handle.createWritable();
						await w.write(updated);
						await w.close();
						written = true;
					}
					else
					{
						downloadBytes(updated, src.name);
					}

					newTable = await readTable(updated, src.name, current.sheet, cfg.pfdKeyCol);
				}
				catch (e)
				{
					ctx.err = (e.name == 'NoModificationAllowedError' || e.name == 'InvalidStateError') ?
						src.name + ' is open in another program. Close it in Excel and try again.' : e.message;
					render();

					return;
				}
			}

			ui.hideDialog();
			model.beginUpdate();

			try
			{
				plan.forEach(function(p)
				{
					if (p.old != p.next)
					{
						if (onThisPage(p)) setAttrs(p.edge, {stream: p.next});
						else setAttrsOnPage(p.page, p.edge, {stream: p.next});
					}
				});

				// So other students' copies of the workbook can be checked and updated when they next sync
				if (plan.some(function(p) { return p.old != p.next; }))
				{
					recordRenumber(plan);
				}

				if (newTable != null)
				{
					lastTable = newTable;

					if (written)
					{
						tableSource = ctx.source;
					}

					applyTable(newTable, getCfg());
					saveSnap(getCfg(), newTable, lastEqTable);
				}
			}
			finally
			{
				model.endUpdate();
			}

			var n = plan.filter(function(p) { return p.old != p.next; }).length;
			flash(plan.filter(function(p) { return p.old != p.next && onThisPage(p); }).map(function(p) { return p.edge; }));
			toast('Renumbered ' + n + ' stream' + (n == 1 ? '' : 's') + '.' + (newTable == null ? '' : written ?
				' ' + ctx.source.name + ' was updated to match.' :
				' Replace ' + ctx.source.name + ' with the downloaded copy before the next sync.'));
		}

		render();
		showDialog('Renumber streams', 'Numbers streams from the upper left to the bottom right of the page.',
			body, [button('Cancel', function() { ui.hideDialog(); }), okBtn], 640, 600);

		if (ctx.source != null && linked)
		{
			loadTable(ctx.source);
		}
	}

	// ---------------------------------------------------------------------------------
	// Double-click opens the PFD dialogs instead of editing the label text
	// ---------------------------------------------------------------------------------

	var graphDblClick = graph.dblClick;

	graph.dblClick = function(evt, cell)
	{
		var target = pfdTarget(cell);

		if (target != null && this.isEnabled() && pick == null)
		{
			if (isStream(target))
			{
				openStreamDialog(target);
			}
			else
			{
				openNodeEditDialog(target);
			}

			mxEvent.consume(evt);

			return;
		}

		graphDblClick.apply(this, arguments);
	};

	// ---------------------------------------------------------------------------------
	// Sidebar palette: drag symbols straight onto the page (tags are assigned on drop)
	// ---------------------------------------------------------------------------------

	var paletteElts = [];

	function addPalette()
	{
		var sb = ui.sidebar;

		if (sb == null || sb.container == null)
		{
			return;
		}

		paletteElts.forEach(function(e) { if (e.parentNode != null) e.parentNode.removeChild(e); });
		paletteElts = [];

		function entry(k)
		{
			var T = TYPES[k];

			return sb.createVertexTemplateEntry(equipmentStyle(k, true), T.w, T.h, equipmentValue(k, '', T.label, DEFAULT_AREA), T.label, null, null,
				'pfd equipment ' + T.group.toLowerCase() + ' ' + T.prefix.toLowerCase());
		}

		function heading(text)
		{
			return function() { return el('div', {class: 'pfd-pal-head'}, [text]); };
		}

		// One palette for everything: course symbols, boundaries, draw.io's process equipment by group,
		// then the student's own uploads
		var keys = Object.keys(TYPES), fns = [heading(SECTION.course)];
		fns = fns.concat(keys.filter(function(k) { return TYPES[k].course; }).map(entry));
		fns.push(heading('Boundaries'));
		fns = fns.concat(Object.keys(BOUNDS).map(function(k)
		{
			var sz = boundSize(k);

			return sb.createVertexTemplateEntry(boundaryStyle(k), sz.w, sz.h, boundaryValue(k, BOUNDS[k]), BOUNDS[k] + (k == 'junction' || k == 'offpage' ? '' : ' boundary'),
				null, null, 'pfd boundary ' + k + (k == 'junction' ? ' split merge tee' : k == 'offpage' ? ' page continuation' : ''));
		}));
		PROCESS_GROUPS.forEach(function(g)
		{
			fns.push(heading(g[0]));
			fns = fns.concat(g[1].map(function(row) { return entry(row[0]); }));
		});

		var mine = keys.filter(function(k) { return TYPES[k].img != null; });

		if (mine.length > 0)
		{
			fns.push(heading(SECTION.mine));
			fns = fns.concat(mine.map(entry));
		}

		sb.addPaletteFunctions('pfdSymbols', 'PFD Symbols', true, fns);

		if (sb.palettes != null && sb.palettes.pfdSymbols != null)
		{
			paletteElts = sb.palettes.pfdSymbols.slice();
		}

		// Move the palettes (title + content each) to just below the Scratchpad, at the top of the shape list
		var parent = (paletteElts.length > 0) ? paletteElts[0].parentNode : null;

		if (parent != null && paletteElts.every(function(e) { return e.parentNode === parent; }))
		{
			// Above draw.io's General palette (the Scratchpad may only be added after the plugin loads)
			var general = (sb.palettes != null && sb.palettes.general != null) ? sb.palettes.general[0] : null;
			var anchor = (general != null && general.parentNode === parent) ? general :
				Array.from(parent.children).filter(function(c) { return c.classList.contains('geTitle') && paletteElts.indexOf(c) < 0; })[0];

			if (anchor != null)
			{
				paletteElts.forEach(function(e) { parent.insertBefore(e, anchor); });
			}
		}
	}

	// ---------------------------------------------------------------------------------
	// Actions and menus
	// ---------------------------------------------------------------------------------

	mxResources.parse([
		'pfdTools=PFD Tools',
		'pfdAddEquipment=Add equipment',
		'pfdAddStream=Add stream',
		'pfdReplaceEquipment=Replace equipment',
		'pfdRenumber=Renumber streams',
		'pfdConnectTable=Connect tables',
		'pfdGenerateWorkbook=Generate workbook',
		'pfdSyncTable=Sync now',
		'pfdAutoSync=Sync when the spreadsheet is saved',
		'pfdDisconnectTable=Disconnect tables',
		'pfdDisconnectEquipment=Disconnect equipment table',
		'pfdEqLabels=Equipment labels',
		'pfdEqShow_W=Show W (power)',
		'pfdEqShow_R=Show R (reaction heat)',
		'pfdEqShow_Q=Show Q (heat duty)',
		'pfdEqHideZero=Hide zero values',
		'pfdEqOneLine=One line under the tag',
		'pfdShowValues=Show values on labels',
		'pfdConvertEdges=Make selected arrows into streams',
		'pfdTidyLabels=Tidy stream labels',
		'pfdEnergySettings=Units and labels',
		'pfdTagPosition=Tag position',
		'pfdTagAuto=Auto: clear of streams',
		'pfdEditSelected=Edit PFD properties'
	].join('\n'));

	ui.actions.addAction('pfdAddEquipment...', function() { openEquipmentDialog(); });
	ui.actions.addAction('pfdAddStream...', function() { startStreamPick(null); });
	ui.actions.addAction('pfdReplaceEquipment...', function()
	{
		var t = pfdTarget(graph.getSelectionCell());

		if (graph.getSelectionCount() == 1 && isEquipment(t)) openEquipmentDialog({replace: t});
		else toast('Select the piece of equipment to replace first.');
	});
	ui.actions.addAction('pfdRenumber...', function() { openRenumberDialog(); });
	ui.actions.addAction('pfdConnectTable...', function() { openConnectDialog(); });
	ui.actions.addAction('pfdGenerateWorkbook...', function() { openGenerateWorkbook(); });
	ui.actions.addAction('pfdSyncTable', function() { syncNow(false); }, null, null, null);
	ui.actions.addAction('pfdDisconnectTable', function() { disconnectTable(); });
	ui.actions.addAction('pfdDisconnectEquipment', function() { disconnectEquipment(); });

	// Equipment labels submenu: page-wide choice of W/R/Q, zeros and layout
	ENERGY.forEach(function(e)
	{
		var a = ui.actions.addAction('pfdEqShow_' + e.key, function()
		{
			var show = getCfg().pfdEqShow.replace('-', '');
			show = (show.indexOf(e.key) >= 0) ? show.replace(e.key, '') : show + e.key;
			setCfg({pfdEqShow: ENERGY.filter(function(x) { return show.indexOf(x.key) >= 0; }).map(function(x) { return x.key; }).join('') || '-'});
		});
		a.setToggleAction(true);
		a.setSelectedCallback(function() { return getCfg().pfdEqShow.indexOf(e.key) >= 0; });
	});

	var zeroAction = ui.actions.addAction('pfdEqHideZero', function() { setCfg({pfdEqHideZero: getCfg().pfdEqHideZero == '1' ? '0' : '1'}); });
	zeroAction.setToggleAction(true);
	zeroAction.setSelectedCallback(function() { return getCfg().pfdEqHideZero == '1'; });

	var lineAction = ui.actions.addAction('pfdEqOneLine', function() { setCfg({pfdEqLayout: getCfg().pfdEqLayout == 'line' ? 'stack' : 'line'}); });
	lineAction.setToggleAction(true);
	lineAction.setSelectedCallback(function() { return getCfg().pfdEqLayout == 'line'; });

	ui.menus.put('pfdEqLabels', new Menu(function(menu, parent)
	{
		ui.menus.addMenuItems(menu, ['pfdEqShow_W', 'pfdEqShow_R', 'pfdEqShow_Q', '-', 'pfdEqHideZero', 'pfdEqOneLine', '-', 'pfdEnergySettings'], parent);
	}));
	ui.actions.addAction('pfdConvertEdges', function() { convertSelectedEdges(); });
	ui.actions.addAction('pfdTidyLabels', function() { tidyLabels(); });
	ui.actions.addAction('pfdTagAuto', function() { setTagPositions('auto'); });
	ui.actions.addAction('pfdEnergySettings...', function() { openEnergySettings(); });

	TAG_POS.forEach(function(p)
	{
		var key = 'pfdTag_' + p[0].replace('-', '_');
		mxResources.parse(key + '=' + p[1]);
		var action = ui.actions.addAction(key, function() { setTagPositions(p[0]); });
		action.setToggleAction(true);

		// Ticked when every selected unit already has this position
		action.setSelectedCallback(function()
		{
			var eq = graph.getSelectionCells().map(pfdTarget).filter(function(c) { return c != null && role(c) == 'equipment'; });

			return eq.length > 0 && eq.every(function(c) { return tagPosOf(c) == p[0]; });
		});
	});

	ui.menus.put('pfdTagPosition', new Menu(function(menu, parent)
	{
		ui.menus.addMenuItems(menu, TAG_POS.map(function(p) { return 'pfdTag_' + p[0].replace('-', '_'); })
			.concat(['-', 'pfdTagAuto']), parent);
	}));
	ui.actions.addAction('pfdEditSelected...', function()
	{
		var t = pfdTarget(graph.getSelectionCell());

		if (isStream(t)) openStreamDialog(t);
		else if (t != null) openNodeEditDialog(t);
	});

	var autoAction = ui.actions.addAction('pfdAutoSync', function()
	{
		setCfg({pfdAutoSync: getCfg().pfdAutoSync == '1' ? '0' : '1'});

		if (getCfg().pfdAutoSync == '1')
		{
			startWatching();
		}
		else
		{
			stopWatching();
		}
	});
	autoAction.setToggleAction(true);
	autoAction.setSelectedCallback(function() { return getCfg().pfdAutoSync == '1'; });

	var valuesAction = ui.actions.addAction('pfdShowValues', function()
	{
		setCfg({pfdLabels: getCfg().pfdLabels == 'number' ? 'values' : 'number'});
	});
	valuesAction.setToggleAction(true);
	valuesAction.setSelectedCallback(function() { return getCfg().pfdLabels != 'number'; });

	function fillMenu(menu, parent)
	{
		var linked = isLinked();
		ui.menus.addMenuItems(menu, ['pfdAddEquipment', 'pfdReplaceEquipment', 'pfdAddStream', 'pfdConvertEdges', 'pfdRenumber', '-', 'pfdGenerateWorkbook', 'pfdConnectTable'], parent);

		if (linked)
		{
			ui.menus.addMenuItems(menu, ['pfdSyncTable'].concat(canWatchFiles() ? ['pfdAutoSync'] : [],
				isEqLinked() ? ['pfdDisconnectEquipment'] : [], ['pfdDisconnectTable']), parent);
		}

		ui.menus.addMenuItems(menu, ['-', 'pfdShowValues', 'pfdTidyLabels', 'pfdEnergySettings'], parent);
		ui.menus.addSubmenu('pfdEqLabels', menu, parent);
		ui.menus.addSubmenu('pfdTagPosition', menu, parent);
	}

	ui.menus.put('pfdTools', new Menu(fillMenu));

	var extrasMenu = ui.menus.get('extras');

	if (extrasMenu != null)
	{
		var extrasFunct = extrasMenu.funct;

		extrasMenu.funct = function(menu, parent)
		{
			extrasFunct.apply(this, arguments);
			ui.menus.addMenuItems(menu, ['-'], parent);
			ui.menus.addSubmenu('pfdTools', menu, parent);
		};
	}

	// draw.io's newer layout (the default for new users on app.diagrams.net from 32.8) has no menubar
	// and no Extras menu; its "..." menu is simpleMore
	var moreMenu = ui.menus.get('simpleMore');

	if (moreMenu != null)
	{
		var moreFunct = moreMenu.funct;

		moreMenu.funct = function(menu, parent)
		{
			moreFunct.apply(this, arguments);
			ui.menus.addMenuItems(menu, ['-'], parent);
			ui.menus.addSubmenu('pfdTools', menu, parent);
		};
	}

	// A top-level menu where the classic menubar is visible
	if (ui.menubar != null && ui.menubar.container != null)
	{
		var helpElt = null;

		Array.from(ui.menubar.container.children).forEach(function(c)
		{
			if (c.textContent == mxResources.get('help')) helpElt = c;
		});

		var menuElt = ui.menubar.addMenu(mxResources.get('pfdTools'), fillMenu, helpElt);

		// addMenu gives the item the menubar's own class; match the neighbouring items instead
		if (helpElt != null && menuElt != null)
		{
			menuElt.className = helpElt.className;
		}
	}

	// Right-click menu
	var createPopupMenu = ui.menus.createPopupMenu;

	ui.menus.createPopupMenu = function(menu, cell, evt)
	{
		createPopupMenu.apply(this, arguments);

		var t = pfdTarget(graph.getSelectionCell());
		var items = [];

		if (graph.getSelectionCount() == 1 && t != null)
		{
			items.push('pfdEditSelected');

			if (isEquipment(t)) items.push('pfdReplaceEquipment');
		}

		if (graph.getSelectionCells().some(function(c) { return model.isEdge(c) && !isStream(c) && isNode(c.source) && isNode(c.target); }))
		{
			items.push('pfdConvertEdges');
		}

		if (items.length)
		{
			this.addMenuItems(menu, ['-'].concat(items), null, evt);
		}

		if (graph.getSelectionCells().some(function(c) { var t2 = pfdTarget(c); return t2 != null && role(t2) == 'equipment'; }))
		{
			if (!items.length)
			{
				this.addMenuItems(menu, ['-'], null, evt);
			}

			this.addSubmenu('pfdTagPosition', menu);
		}
	};

	// Opening another page: bring its labels up to date (links, units or connectors may have changed
	// while it was hidden) and sync it from the workbook if it shares the one already open
	// A page added after the file was linked (or never linked when the others were) joins the link,
	// unless the link was made for one page only. Returns the workbook's name if it did.
	function adoptLink()
	{
		if (isLinked())
		{
			return null;
		}

		var from = pageList().map(function(p) { return (p === ui.currentPage) ? null : pageRoot(p); })
			.filter(function(r) { return r != null && attr(r, 'pfdTableFile') != '' && attr(r, 'pfdLinkOnly') != '1'; })[0];

		if (from == null)
		{
			return null;
		}

		var values = {};

		CFG_KEYS.forEach(function(k)
		{
			var v = attr(from, k);

			// Link settings always; the other page's units and label choices only where this page has none
			if (k != 'pfdLastSync' && v != '' && (DISPLAY_KEYS.indexOf(k) < 0 || attr(model.root, k) == '')) values[k] = v;
		});

		setAttrs(model.root, values);

		return values.pfdTableFile;
	}

	ui.editor.addListener('pageSelected', function()
	{
		try
		{
			var adopted = null;

			model.beginUpdate();

			try
			{
				adopted = adoptLink();
				refreshStreams();
			}
			finally
			{
				model.endUpdate();
			}

			var cfg = getCfg();

			if (adopted != null)
			{
				toast('This page is linked to ' + adopted + ', like the rest of the file.' +
					((tableSource != null && tableSource.kind != 'once') ? '' : ' Use Sync now to update its labels.'));
			}

			if (isLinked() && tableSource != null && tableSource.kind != 'once' && tableSource.name == cfg.pfdTableFile)
			{
				syncNow(true);
			}
		}
		catch (e)
		{
			if (window.console != null) console.error('PFD Tools: page refresh failed', e);
		}
	});

	addPalette();

	// Labels on pages created by older versions or edited without the plugin
	model.beginUpdate();

	try
	{
		refreshStreams();
	}
	finally
	{
		model.endUpdate();
	}

	// Expose a small API for testing and course scripts
	window.PFDTools = {
		version: PFD_VERSION,
		openGenerateWorkbook: openGenerateWorkbook,
		columnUnit: function(qty, header) { return columnUnit(qty, header, getCfg()); },
		buildWorkbook: async function() { return buildXlsx(workbookSheets(getCfg(), diagramTitle())); },
		linkGenerated: linkGenerated,
		openEquipmentDialog: openEquipmentDialog,
		startStreamPick: startStreamPick,
		openStreamDialog: openStreamDialog,
		openConnectDialog: openConnectDialog,
		syncNow: syncNow,
		readTable: readTable,
		applyTable: function(table, eqTable)
		{
			lastTable = table;
			lastEqTable = (eqTable != null) ? eqTable : lastEqTable;

			return applyTable(table, getCfg(), isEqLinked() ? lastEqTable : null);
		},
		disconnectEquipment: disconnectEquipment,
		openEnergySettings: openEnergySettings,
		tidyLabels: tidyLabels,
		setTagPositions: setTagPositions,
		tagPosOf: tagPosOf,
		openRenumberDialog: openRenumberDialog,
		renumberPlan: renumberPlan,
		rewriteKeys: rewriteKeys,
		setConfig: setCfg,
		getConfig: getCfg,
		// Scripted building, e.g. for course example files. x/y are the centre of the shape.
		addEquipment: function(o)
		{
			var T = TYPES[o.type], area = o.area || DEFAULT_AREA;

			// Energy as W/R/Q (or the older 'power' for W)
			var energy = {W: num((o.W != null) ? o.W : o.power), R: num(o.R), Q: num(o.Q)};

			return insertNode(equipmentValue(o.type, o.tag || genTag(T.prefix, area), o.name || T.label, area, energy),
				equipmentStyle(o.type), T.w, T.h, {x: o.x, y: o.y});
		},
		addBoundary: function(o)
		{
			var sz = boundSize(o.btype);

			return insertNode(boundaryValue(o.btype, o.name, (o.page != null) ? pageById(o.page) || o.page : null), boundaryStyle(o.btype), sz.w, sz.h, {x: o.x, y: o.y});
		},
		addStream: function(o)
		{
			var kind = o.kind || 'material';

			return insertStream({from: o.from, to: o.to, num: o.num || nextStreamNum(kind), kind: kind, desc: o.desc || '',
				phase: o.phase || 'Solid', flow: num(o.flow), temp: num(o.temp), pressure: num(o.pressure), gauge: !!o.gauge,
				duty: num(o.duty), enthalpy: num(o.enthalpy)});
		}
	};
});
