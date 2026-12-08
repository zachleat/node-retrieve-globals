import test from "node:test";
import assert from "node:assert";
import { RetrieveGlobals } from "../retrieveGlobals.js";
import { isSupported } from "../util/vmModules.js";
import { getWorkingDirectory } from "../util/getWorkingDirectory.js";

const IS_VM_MODULES_SUPPORTED = isSupported();

test("var", async () => {
	let vm = new RetrieveGlobals(`var a = 1;`);
	assert.deepStrictEqual(await vm.getGlobalContext(), { a: 1 });
});

test("Date, issue #6", async () => {
	let vm = new RetrieveGlobals(`const mydate = new Date();`);
	let { mydate } = await vm.getGlobalContext(undefined, {
		reuseGlobal: true
	});
	assert.ok(mydate instanceof Date);
});

test("isPlainObject", async () => {
	// from eleventy-utils
	function isPlainObject(value) {
		if (value === null || typeof value !== "object") {
			return false;
		}
		let proto = Object.getPrototypeOf(value);
		return !proto || proto === Object.prototype;
	};

	let vm = new RetrieveGlobals("var a = 1;");
	assert.ok(isPlainObject(await vm.getGlobalContext()));
});

test("isPlainObject deep", async () => {
	// from eleventy-utils
	function isPlainObject(value) {
		if (value === null || typeof value !== "object") {
			return false;
		}
		let proto = Object.getPrototypeOf(value);
		return !proto || proto === Object.prototype;
	};

	let vm = new RetrieveGlobals("var a = { b: 1, c: { d: {} } };");
	let obj = await vm.getGlobalContext();
	assert.ok(isPlainObject(obj.a.c));
	assert.ok(isPlainObject(obj.a.c.d));
});

test("isPlainObject deep circular", async () => {
	// from eleventy-utils
	function isPlainObject(value) {
		if (value === null || typeof value !== "object") {
			return false;
		}
		let proto = Object.getPrototypeOf(value);
		return !proto || proto === Object.prototype;
	};

	let vm = new RetrieveGlobals(`
var a = { a: 1 };
var b = { b: a };
a.b = b;
`);
	let obj = await vm.getGlobalContext();
	assert.ok(isPlainObject(obj.a.b));
	assert.ok(isPlainObject(obj.b.b));
});


test("var with data", async () => {
	let vm = new RetrieveGlobals("var a = b;");
	assert.deepStrictEqual(await vm.getGlobalContext({ b: 2 }), { a: 2 });
});

test("let with data", async () => {
	let vm = new RetrieveGlobals("let a = b;");
	assert.deepStrictEqual(await vm.getGlobalContext({ b: 2 }), { a: 2 });
});

test("const with data", async () => {
	let vm = new RetrieveGlobals("const a = b;");
	assert.deepStrictEqual(await vm.getGlobalContext({ b: 2 }), { a: 2 });
});

test("function", async () => {
	let vm = new RetrieveGlobals("function testFunction() {}");
	let ret = await vm.getGlobalContext();
	assert.ok(typeof ret.testFunction === "function");
});

test("async let", async () => {
	let vm = new RetrieveGlobals(`let b = await Promise.resolve(1);`);
	let ret = await vm.getGlobalContext();
	assert.deepStrictEqual(ret, { b: 1 });
});

test("destructured assignment via object", async () => {
	let vm = new RetrieveGlobals(`const { a } = { a: 1 };`);
	let ret = await vm.getGlobalContext();
	assert.strictEqual(typeof ret.a, "number");
	assert.strictEqual(ret.a, 1);
});

test("destructured assignment via Array", async () => {
	let vm = new RetrieveGlobals(`const [a, b] = [1, 2];`);
	let ret = await vm.getGlobalContext();
	assert.strictEqual(typeof ret.a, "number");
	assert.strictEqual(typeof ret.b, "number");
	assert.strictEqual(ret.a, 1);
	assert.strictEqual(ret.b, 2);
});

test("global: same console.log", async () => {
	let vm = new RetrieveGlobals(`const b = console.log`);
	let ret = await vm.getGlobalContext(undefined, {
		reuseGlobal: false
	});
	assert.notStrictEqual(ret.b, console.log);

	let ret2 = await vm.getGlobalContext(undefined, {
		reuseGlobal: true
	});
	assert.strictEqual(ret2.b, console.log);
});

test("global: Same URL", async () => {
	let vm = new RetrieveGlobals(`const b = URL;`);
	let ret = await vm.getGlobalContext(undefined, {
		reuseGlobal: true
	});
	assert.strictEqual(ret.b, URL);
});

test("return array", async () => {
	let vm = new RetrieveGlobals("let b = [1,2,3];");
	let globals = await vm.getGlobalContext();
	assert.ok(Array.isArray(globals.b));
	// Arrays keep the `vm` realm’s Array prototype, which deepStrictEqual rejects.
	assert.deepEqual(globals.b, [1,2,3]);
});

test("`require` Compatibility", async () => {
	let vm = new RetrieveGlobals(`const { noop } = require("@zachleat/noop");
const b = 1;`);
	let ret = await vm.getGlobalContext(undefined, {
		addRequire: true,
	});
	assert.strictEqual(typeof ret.noop, "function");
	assert.strictEqual(ret.b, 1);
});

// Works with --experimental-vm-modules, remove this when modules are stable
if(IS_VM_MODULES_SUPPORTED) {
	test("dynamic import (no code transformation) (requires --experimental-vm-modules in Node v20.10)", async () => {
		let vm = new RetrieveGlobals(`const { noop } = await import("@zachleat/noop");`);
		let ret = await vm.getGlobalContext(undefined, {
			dynamicImport: true
		});
		assert.strictEqual(typeof ret.noop, "function");
	});
}

test("dynamic import (no code transformation) (experimentalModuleApi explicit true)", async () => {
	let vm = new RetrieveGlobals(`const { noop } = await import("@zachleat/noop");`);
	let ret = await vm.getGlobalContext(undefined, {
		dynamicImport: true, // irrelevant for fallback case, important for --experimental-vm-modules support case
		experimentalModuleApi: true, // Needs to be true here because there are no top level `import`
	});
	assert.strictEqual(typeof ret.noop, "function");
});

// This would require --experimental-vm-modules in Node v20.10, but instead falls back to `experimentalModuleApi` automatically
test("ESM import", async () => {
	let vm = new RetrieveGlobals(`import { noop } from "@zachleat/noop";
const b = 1;`, {
		transformEsmImports: true,
	});
	let ret = await vm.getGlobalContext(undefined, {
		// experimentalModuleApi: true, // implied
		dynamicImport: true,
	});
	assert.strictEqual(typeof ret.noop, "function");
	assert.strictEqual(ret.b, 1);
});

// This would require --experimental-vm-modules in Node v20.10, but instead falls back to `experimentalModuleApi` automatically
test("ESM import (experimentalModuleApi implied true)", async () => {
	let vm = new RetrieveGlobals(`import { noop } from "@zachleat/noop";
const b = 1;`, {
		transformEsmImports: true,
	});
	let ret = await vm.getGlobalContext(undefined, {
		// experimentalModuleApi: true,
	});
	assert.strictEqual(typeof ret.noop, "function");
	assert.strictEqual(ret.b, 1);
});

// This would require --experimental-vm-modules in Node v20.10, but instead falls back to `experimentalModuleApi` automatically
test("ESM import (experimentalModuleApi explicit true)", async () => {
	// let vm = new RetrieveGlobals(`import { noop } from "@zachleat/noop";
	let vm = new RetrieveGlobals(`import { noop } from "@zachleat/noop";
const b = 1;`, {
		transformEsmImports: true, // overridden to false when --experimental-vm-modules
	});
	let ret = await vm.getGlobalContext(undefined, {
		experimentalModuleApi: true, // overridden to false when --experimental-vm-modules
	});
	assert.strictEqual(typeof ret.noop, "function");
	assert.strictEqual(ret.b, 1);
});

// This does not require --experimental-vm-modules in Node v20.10+ as it has no imports
test("No imports, with data", async () => {
	let vm = new RetrieveGlobals(`const b = inputData;`, {
		transformEsmImports: true,
	});
	let ret = await vm.getGlobalContext({ inputData: "hi" }, {
		// experimentalModuleApi: true, // implied false
	});

	assert.strictEqual(ret.b, "hi");
});

// This does not require --experimental-vm-modules in Node v20.10+ as it has no imports
test("No imports, with JSON unfriendly data", async () => {
	let vm = new RetrieveGlobals(`const b = fn;`, {
		transformEsmImports: true,
	});
	let ret = await vm.getGlobalContext({ fn: function() {} }, {
		// experimentalModuleApi: true, // implied false
	});
	assert.strictEqual(typeof ret.b, "function");
});

// This requires --experimental-vm-modules in Node v20.10+ and uses the experimentalModuleApi because it has imports
test("With imports, with JSON unfriendly data", async () => {
	let vm = new RetrieveGlobals(`import { noop } from "@zachleat/noop";
const b = fn;`, {
		transformEsmImports: true,
	});

	if(IS_VM_MODULES_SUPPORTED) {
		// Works fine with --experimental-vm-modules
		let ret = await vm.getGlobalContext({ fn: function() {} }, {
			// experimentalModuleApi: true, // implied false
		});
		assert.strictEqual(typeof ret.b, "function");
	} else {
		// This throws if --experimental-vm-modules not set
		await assert.rejects(async () => {
			let ret = await vm.getGlobalContext({ fn: function() {} }, {
				// experimentalModuleApi: true, // implied true
			});
		});
	}
});

if(IS_VM_MODULES_SUPPORTED) {
	test("import.meta.url works", async () => {
		let vm = new RetrieveGlobals(`const b = import.meta.url;`, {
			filePath: import.meta.url
		});

		let ret = await vm.getGlobalContext();
		assert.strictEqual(ret.b, import.meta.url);
	});

	test("import.meta.url has the current working directory (if not passed via filePath)", async () => {
		let vm = new RetrieveGlobals(`const b = import.meta.url;`, {
			// filePath: import.meta.url
		});

		let ret = await vm.getGlobalContext();
		assert.strictEqual(ret.b, getWorkingDirectory());
	});
}