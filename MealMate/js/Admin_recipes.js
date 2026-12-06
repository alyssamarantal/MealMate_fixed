// Admin_recipes.js - the Manage Recipes page (talks to php/Admin_recipes.php)
document.addEventListener("DOMContentLoaded", () => {

  const tableBody = document.getElementById("recipeTableBody");
  if (!tableBody) return;   // not the admin page

  const adminContent = document.getElementById("adminContent");
  const deniedBox = document.getElementById("deniedBox");

  const addRecipeBtn = document.getElementById("addRecipeBtn");
  const adminSearch = document.getElementById("adminSearch");
  const recipeCount = document.getElementById("recipeCount");

  const recipeModal = document.getElementById("recipeModal");
  const recipeModalTitle = document.getElementById("recipeModalTitle");
  const recipeForm = document.getElementById("recipeForm");
  const closeRecipeModalBtn = document.getElementById("closeRecipeModalBtn");
  const cancelRecipeBtn = document.getElementById("cancelRecipeBtn");
  const saveRecipeBtn = document.getElementById("saveRecipeBtn");
  const recipeFormError = document.getElementById("recipeFormError");

  const recipeName = document.getElementById("recipeName");
  const recipeCategory = document.getElementById("recipeCategory");
  const recipeCost = document.getElementById("recipeCost");
  const recipeServings = document.getElementById("recipeServings");
  const recipeTime = document.getElementById("recipeTime");
  const recipeImage = document.getElementById("recipeImage");
  const recipeImageFile = document.getElementById("recipeImageFile");
  const imagePreview = document.getElementById("imagePreview");
  const imagePlaceholder = document.getElementById("imagePlaceholder");
  const imageMsg = document.getElementById("imageMsg");
  const recipeDescription = document.getElementById("recipeDescription");
  const recipeInstructions = document.getElementById("recipeInstructions");
  const recipePublic = document.getElementById("recipePublic");

  const ingredientRows = document.getElementById("ingredientRows");
  const addIngredientRowBtn = document.getElementById("addIngredientRowBtn");
  const ingredientNamesList = document.getElementById("ingredientNames");

  const deleteModal = document.getElementById("recipeDeleteModal");
  const deleteRecipeName = document.getElementById("deleteRecipeName");
  const cancelDeleteBtn = document.getElementById("cancelRecipeDeleteBtn");
  const confirmDeleteBtn = document.getElementById("confirmRecipeDeleteBtn");

  let recipes = [];
  let editingId = null;
  let idToDelete = null;

  const inputClass = "border border-orange-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-amber-600";

  // ---------- talk to the server ----------
  async function api(body) {
    let res, text;
    try {
      res = await fetch("php/Admin_recipes.php", body ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      } : undefined);
      text = await res.text();
    } catch (e) {
      return { success: false, error: "Could not reach the server. Is Apache running?" };
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.error("Admin_recipes.php returned:", text);
      return { success: false, error: "Server error (HTTP " + res.status + "): " + text.slice(0, 200) };
    }
    data.status = res.status;
    return data;
  }

  function showDenied() {
    adminContent.classList.add("hidden");
    deniedBox.classList.remove("hidden");
  }

  async function loadRecipes() {
    const data = await api();

    if (data.status === 401) { window.location.href = "login.html"; return; }
    if (data.status === 403) { showDenied(); return; }
    if (!data.success) { alert(data.error || "Could not load recipes."); return; }

    recipes = data.recipes;

    // category dropdown
    const current = recipeCategory.value;
    recipeCategory.innerHTML = '<option value="">Select category</option>';
    data.categories.forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      recipeCategory.appendChild(opt);
    });
    recipeCategory.value = current;

    // ingredient suggestions
    ingredientNamesList.innerHTML = "";
    data.ingredient_names.forEach(n => {
      const opt = document.createElement("option");
      opt.value = n;
      ingredientNamesList.appendChild(opt);
    });

    renderTable();
  }

  // ---------- table ----------
  function td(className, text) {
    const cell = document.createElement("td");
    cell.className = className;
    if (text !== undefined) cell.textContent = text;
    return cell;
  }

  function peso(n) {
    return "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function renderTable() {
    const query = (adminSearch?.value || "").toLowerCase().trim();
    const visible = recipes.filter(r => r.name.toLowerCase().includes(query));

    recipeCount.textContent = visible.length + (visible.length === 1 ? " Recipe" : " Recipes");
    tableBody.innerHTML = "";

    if (!visible.length) {
      const tr = document.createElement("tr");
      const cell = td("px-5 py-8 text-center text-gray-500", "No recipes found.");
      cell.colSpan = 8;
      tr.appendChild(cell);
      tableBody.appendChild(tr);
      return;
    }

    visible.forEach(r => {
      const tr = document.createElement("tr");
      tr.className = "hover:bg-orange-50 transition";

      const nameCell = td("px-5 py-4");
      const nameSpan = document.createElement("span");
      nameSpan.className = "font-medium text-gray-800";
      nameSpan.textContent = r.name;
      nameCell.appendChild(nameSpan);

      const visCell = td("px-5 py-4");
      const badge = document.createElement("span");
      badge.className = (r.is_public ? "bg-green-100 text-green-700" : "bg-gray-200 text-gray-600") +
        " px-3 py-1 rounded-full text-xs font-semibold";
      badge.textContent = r.is_public ? "Public" : "Hidden";
      visCell.appendChild(badge);

      const actions = td("px-5 py-4");
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "text-amber-800 hover:text-amber-950 mr-2";
      editBtn.title = "Edit";
      editBtn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
      editBtn.addEventListener("click", () => openForm(r));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "text-red-500 hover:text-red-700";
      delBtn.title = "Delete";
      delBtn.innerHTML = '<i class="fa-solid fa-trash"></i>';
      delBtn.addEventListener("click", () => openDelete(r));
      actions.append(editBtn, delBtn);

      tr.append(
        nameCell,
        td("px-5 py-4 text-gray-600", r.category || "—"),
        td("px-5 py-4 text-gray-600", peso(r.estimated_cost)),
        td("px-5 py-4 text-gray-600", r.servings),
        td("px-5 py-4 text-gray-600", r.preparation_time + " min"),
        td("px-5 py-4 text-gray-600", r.ingredients.length),
        visCell,
        actions
      );
      tableBody.appendChild(tr);
    });
  }

  adminSearch?.addEventListener("input", renderTable);

  // Suggestions while typing: recipe names
  if (window.attachSuggestions) {
    window.attachSuggestions(adminSearch, q => {
      const seen = new Set();
      return recipes
        .filter(x => x.name.toLowerCase().includes(q) && !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase()))
        .sort((a, b) =>
          (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) ||
          a.name.localeCompare(b.name))
        .slice(0, 6)
        .map(x => ({ text: x.name, tag: "Recipe" }));
    });
  }

  // ---------- ingredient rows in the form ----------
  function addIngredientRow(ing) {
    const row = document.createElement("div");
    row.className = "grid grid-cols-12 gap-2 items-center";

    const name = document.createElement("input");
    name.type = "text";
    name.placeholder = "Ingredient";
    name.setAttribute("list", "ingredientNames");
    name.className = inputClass + " col-span-5";
    name.dataset.field = "name";

    const qty = document.createElement("input");
    qty.type = "number";
    qty.min = "0.01";
    qty.step = "any";
    qty.placeholder = "Qty";
    qty.className = inputClass + " col-span-3";
    qty.dataset.field = "quantity";

    const unit = document.createElement("input");
    unit.type = "text";
    unit.placeholder = "Unit";
    unit.setAttribute("list", "unitList");
    unit.className = inputClass + " col-span-3";
    unit.dataset.field = "unit";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "col-span-1 text-red-500 hover:text-red-700";
    remove.title = "Remove";
    remove.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    remove.addEventListener("click", () => row.remove());

    if (ing) {
      name.value = ing.name;
      qty.value = Number(ing.quantity);
      unit.value = ing.unit;
    }

    row.append(name, qty, unit, remove);
    ingredientRows.appendChild(row);
  }

  addIngredientRowBtn.addEventListener("click", () => addIngredientRow());

  function collectIngredients() {
    const list = [];
    ingredientRows.querySelectorAll(".grid").forEach(row => {
      const name = row.querySelector('[data-field="name"]').value.trim();
      const quantity = row.querySelector('[data-field="quantity"]').value;
      const unit = row.querySelector('[data-field="unit"]').value.trim();
      if (name || quantity || unit) list.push({ name, quantity, unit });   // ignore completely empty rows
    });
    return list;
  }

  // ---------- recipe photo upload ----------
  function setPreview(path) {
    recipeImage.value = path || "";
    if (path) {
      imagePreview.src = path;
      imagePreview.classList.remove("hidden");
      imagePlaceholder.classList.add("hidden");
    } else {
      imagePreview.removeAttribute("src");
      imagePreview.classList.add("hidden");
      imagePlaceholder.classList.remove("hidden");
    }
  }

  function showImageMsg(text, ok) {
    imageMsg.textContent = text;
    imageMsg.className = "text-xs mt-1 " + (ok ? "text-green-700" : "text-red-700");
    imageMsg.classList.toggle("hidden", !text);
  }

  recipeImageFile.addEventListener("change", async () => {
    const file = recipeImageFile.files[0];
    if (!file) return;
    showImageMsg("", true);

    if (file.size > 2 * 1024 * 1024) {
      recipeImageFile.value = "";
      return showImageMsg("That photo is too big. Please choose one under 2 MB.", false);
    }

    const form = new FormData();
    form.append("image", file);
    saveRecipeBtn.disabled = true;
    showImageMsg("Uploading...", true);

    try {
      const res = await fetch("php/upload_recipe_image.php", { method: "POST", body: form });
      const data = await res.json();
      if (data.success) {
        setPreview(data.path);
        showImageMsg("Photo uploaded.", true);
      } else {
        showImageMsg(data.error || "Upload failed.", false);
      }
    } catch (e) {
      showImageMsg("Could not upload the photo. Is Apache running?", false);
    }
    saveRecipeBtn.disabled = false;
    recipeImageFile.value = "";   // so choosing the same file again still works
  });

  // ---------- add / edit form ----------
  function showFormError(text) {
    recipeFormError.textContent = text;
    recipeFormError.classList.toggle("hidden", !text);
  }

  function openForm(recipe) {
    editingId = recipe ? recipe.id : null;
    recipeForm.reset();
    ingredientRows.innerHTML = "";
    showFormError("");
    setPreview("");
    showImageMsg("", true);

    if (recipe) {
      recipeModalTitle.textContent = "Edit Recipe";
      recipeName.value = recipe.name;
      recipeCategory.value = recipe.category_id;
      recipeCost.value = Number(recipe.estimated_cost);
      recipeServings.value = recipe.servings;
      recipeTime.value = recipe.preparation_time;
      setPreview(recipe.image || "");
      recipeDescription.value = recipe.description || "";
      recipeInstructions.value = recipe.instructions;
      recipePublic.checked = !!recipe.is_public;
      recipe.ingredients.forEach(addIngredientRow);
    } else {
      recipeModalTitle.textContent = "Add Recipe";
      recipePublic.checked = true;
    }

    if (!ingredientRows.children.length) addIngredientRow();
    recipeModal.classList.remove("hidden");
  }

  function closeForm() {
    recipeModal.classList.add("hidden");
    recipeForm.reset();
    setPreview("");
    showImageMsg("", true);
    editingId = null;
  }

  addRecipeBtn?.addEventListener("click", () => openForm(null));
  closeRecipeModalBtn.addEventListener("click", closeForm);
  cancelRecipeBtn.addEventListener("click", closeForm);

  recipeForm.addEventListener("submit", async e => {
    e.preventDefault();
    showFormError("");

    const ingredients = collectIngredients();
    if (!ingredients.length) return showFormError("Add at least one ingredient.");
    if (ingredients.some(i => !i.name || !i.quantity || !i.unit)) {
      return showFormError("Every ingredient needs a name, quantity and unit.");
    }

    const payload = {
      action: "save",
      id: editingId,
      name: recipeName.value.trim(),
      category_id: recipeCategory.value,
      estimated_cost: recipeCost.value,
      servings: recipeServings.value,
      preparation_time: recipeTime.value,
      image: recipeImage.value.trim(),
      description: recipeDescription.value.trim(),
      instructions: recipeInstructions.value.trim(),
      is_public: recipePublic.checked,
      ingredients
    };

    saveRecipeBtn.disabled = true;
    const data = await api(payload);
    saveRecipeBtn.disabled = false;

    if (!data.success) return showFormError(data.error || "Something went wrong.");

    closeForm();
    await loadRecipes();
  });

  // ---------- delete ----------
  function openDelete(recipe) {
    idToDelete = recipe.id;
    deleteRecipeName.textContent = recipe.name;
    deleteModal.classList.remove("hidden");
  }

  function closeDelete() {
    deleteModal.classList.add("hidden");
    idToDelete = null;
  }

  cancelDeleteBtn.addEventListener("click", closeDelete);
  deleteModal.addEventListener("click", e => { if (e.target === deleteModal) closeDelete(); });

  confirmDeleteBtn.addEventListener("click", async () => {
    if (!idToDelete) return;
    const data = await api({ action: "delete", id: idToDelete });
    closeDelete();
    if (!data.success) { alert(data.error || "Could not delete."); return; }
    await loadRecipes();
  });

  // ---------- start ----------
  loadRecipes();
});