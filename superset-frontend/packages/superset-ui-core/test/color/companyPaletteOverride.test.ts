import {
  CategoricalColorNamespace,
  CategoricalScheme,
  ColorSchemeRegistry,
  getCategoricalSchemeRegistry,
  getIsolatedColorScale,
  getSequentialSchemeRegistry,
  getSharedLabelColor,
  hasActiveCompanyColorOverride,
  SequentialScheme,
  setCompanyColorOverrideScopeActive,
  setCompanyColorPaletteOverride,
  SharedLabelColorSource,
} from '../../src/color';

describe('company palette override safeguards', () => {
  const TEST_SCHEME_ID = '__test_original_scheme__';
  const TEST_SEQ_ID = '__test_original_seq__';

  beforeAll(() => {
    const categoricalRegistry = getCategoricalSchemeRegistry();
    if (!categoricalRegistry.has(TEST_SCHEME_ID)) {
      categoricalRegistry.registerValue(
        TEST_SCHEME_ID,
        new CategoricalScheme({
          id: TEST_SCHEME_ID,
          label: 'Original Test Scheme',
          colors: ['#111111', '#222222', '#333333'],
        }),
      );
    }

    const sequentialRegistry = getSequentialSchemeRegistry();
    if (!sequentialRegistry.has(TEST_SEQ_ID)) {
      sequentialRegistry.registerValue(
        TEST_SEQ_ID,
        new SequentialScheme({
          id: TEST_SEQ_ID,
          label: 'Original Seq Scheme',
          colors: ['#000000', '#FFFFFF'],
        }),
      );
    }
  });

  function getNamespaceClean(name: string) {
    const ns = CategoricalColorNamespace.getNamespace(name);
    ns.resetColors();
    return ns;
  }

  afterEach(() => {
    setCompanyColorOverrideScopeActive(false);
    setCompanyColorPaletteOverride(undefined);
    getNamespaceClean('test-override-ns');
    getNamespaceClean('test-isolated-ns');
    getNamespaceClean('test-cross-chart-ns');
    getSharedLabelColor().clear();
  });

  it('stores overrideScheme externally without polluting keys(), getMap(), or triggering OverwritePolicy.Warn', () => {
    const registry = new ColorSchemeRegistry<CategoricalScheme>();
    const original = new CategoricalScheme({
      id: 'orig',
      colors: ['#111111', '#222222'],
    });
    registry.registerValue('orig', original);

    const override = new CategoricalScheme({
      id: '__company_palette__',
      colors: ['#AA0000', '#00AA00'],
    });

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    registry.setOverrideScheme(override);

    expect(warnSpy).not.toHaveBeenCalled();
    expect(registry.keys()).toEqual(['orig']);
    expect(registry.getMap()).toEqual({ orig: original });
    expect(registry.values()).toEqual([original]);
    expect(registry.entries()).toEqual([{ key: 'orig', value: original }]);
    expect(registry.get('orig')).toBe(override);
    expect(registry.get('orig', true)).toBe(original);

    registry.setOverrideScheme(undefined);
    expect(registry.get('orig')).toBe(original);
    warnSpy.mockRestore();
  });

  it('only activates registry overrides when dashboard scope is active (Explore safety)', () => {
    const categoricalRegistry = getCategoricalSchemeRegistry();
    const companyColors = ['#E63946', '#457B9D', '#2A9D8F'];

    setCompanyColorPaletteOverride(companyColors, 'Brand Colors');
    expect(hasActiveCompanyColorOverride()).toBe(false);
    expect(categoricalRegistry.get(TEST_SCHEME_ID)?.colors).toEqual([
      '#111111',
      '#222222',
      '#333333',
    ]);

    setCompanyColorOverrideScopeActive(true);
    expect(hasActiveCompanyColorOverride()).toBe(true);
    expect(categoricalRegistry.get(TEST_SCHEME_ID)?.colors).toEqual(
      companyColors,
    );
    expect(categoricalRegistry.get(TEST_SCHEME_ID, true)?.colors).toEqual([
      '#111111',
      '#222222',
      '#333333',
    ]);
    expect(categoricalRegistry.keys()).not.toContain('__company_palette__');
    expect(categoricalRegistry.getMap()[TEST_SCHEME_ID]?.colors).toEqual([
      '#111111',
      '#222222',
      '#333333',
    ]);

    // Unmounting Dashboard restores Explore / non-dashboard registries cleanly
    setCompanyColorOverrideScopeActive(false);
    expect(hasActiveCompanyColorOverride()).toBe(false);
    expect(categoricalRegistry.get(TEST_SCHEME_ID)?.colors).toEqual([
      '#111111',
      '#222222',
      '#333333',
    ]);
  });

  it('bypasses forcedItems and skips SharedLabelColor.addSlice when override is active', () => {
    const sharedLabelColor = getSharedLabelColor();
    sharedLabelColor.clear();
    sharedLabelColor.source = SharedLabelColorSource.Dashboard;
    sharedLabelColor.addSlice('Alpha', '#999999', 100);

    const ns = CategoricalColorNamespace.getNamespace('test-override-ns');
    ns.setColor('Alpha', '#ABCDEF');

    const companyColors = ['#FF0000', '#00FF00', '#0000FF'];
    setCompanyColorPaletteOverride(companyColors, 'Corp');
    setCompanyColorOverrideScopeActive(true);

    const scale = ns.getScale(TEST_SCHEME_ID);
    expect(scale.parentForcedColors).toEqual({});

    const alphaColor = scale.getColor('Alpha', 200);
    const betaColor = scale.getColor('Beta', 200);

    expect(alphaColor).toBe('#FF0000');
    expect(betaColor).toBe('#00FF00');
    // SharedLabelColor must not be polluted with Beta or slice 200
    expect(sharedLabelColor.getColorMap().get('Alpha')).toBe('#999999');
    expect(sharedLabelColor.getColorMap().has('Beta')).toBe(false);
    expect(sharedLabelColor.sliceLabelMap.has(200)).toBe(false);

    // Turning off scope restores original forcedItems without mutation
    setCompanyColorOverrideScopeActive(false);
    const restoredScale = ns.getScale(TEST_SCHEME_ID);
    expect(restoredScale.getColor('Alpha')).toBe('#ABCDEF');
  });

  it('bypasses forcedItems in getIsolatedColorScale without mutating namespace', () => {
    const ns = CategoricalColorNamespace.getNamespace('test-isolated-ns');
    ns.setColor('Market A', '#ABCDEF');

    const companyColors = ['#123456', '#654321'];
    setCompanyColorPaletteOverride(companyColors, 'Corp');
    setCompanyColorOverrideScopeActive(true);

    const isolated = getIsolatedColorScale(TEST_SCHEME_ID, 'test-isolated-ns');
    expect(isolated('Market A')).toBe('#123456');
    expect(isolated('Market B')).toBe('#654321');
    expect(ns.forcedItems['Market A']).toBe('#ABCDEF');
  });

  it('builds a safe 3-stop sequential gradient even for 1-color palettes', () => {
    setCompanyColorPaletteOverride(['#1FA8C9'], 'Mono');
    setCompanyColorOverrideScopeActive(true);

    const seqScheme = getSequentialSchemeRegistry().get(TEST_SEQ_ID);
    expect(seqScheme).toBeDefined();
    expect(seqScheme?.colors).toHaveLength(3);
    expect(seqScheme?.colors[1]).toBe('#1FA8C9');

    const interpolated = seqScheme?.getColors(5) ?? [];
    expect(interpolated).toHaveLength(5);
    interpolated.forEach(color => {
      expect(typeof color).toBe('string');
      expect(color.length).toBeGreaterThan(0);
    });
  });

  it('keeps cross-chart label colors consistent and collision-free without touching SharedLabelColor', () => {
    const sharedLabelColor = getSharedLabelColor();
    sharedLabelColor.clear();
    const ns = CategoricalColorNamespace.getNamespace('test-cross-chart-ns');

    setCompanyColorPaletteOverride(['#AA0000', '#00AA00', '#0000AA'], 'Corp');
    setCompanyColorOverrideScopeActive(true);

    const scaleA = ns.getScale(TEST_SCHEME_ID);
    const scaleB = ns.getScale(TEST_SCHEME_ID);

    // Chart A sees X only; Chart B sees [X, Z]: Z must NOT collide with X (#AA0000)
    const xInA = scaleA.getColor('Series X', 1);
    const xInB = scaleB.getColor('Series X', 2);
    const zInB = scaleB.getColor('Series Z', 2);
    const yInA = scaleA.getColor('Series Y', 1);
    const yInB = scaleB.getColor('Series Y', 2);

    expect(xInA).toBe('#AA0000');
    expect(xInB).toBe('#AA0000');
    expect(zInB).toBe('#00AA00');
    expect(yInA).toBe('#0000AA');
    expect(yInB).toBe('#0000AA');
    expect(sharedLabelColor.getColorMap().size).toBe(0);
  });
});
