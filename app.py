from flask import Flask, render_template, request, redirect, session, url_for
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
import datetime

app = Flask(__name__)
app.secret_key = "supersecretkey"

app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///database.db'
db = SQLAlchemy(app)

# -------------------- DATABASE MODELS --------------------

class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(100), unique=True)
    password = db.Column(db.String(200))

class Product(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100))
    price = db.Column(db.Integer)
    image = db.Column(db.String(300))

class Cart(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer)
    product_id = db.Column(db.Integer)
    quantity = db.Column(db.Integer, default=1)

class Order(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer)
    total = db.Column(db.Integer)
    date = db.Column(db.String(100))

# -------------------- INITIAL SETUP --------------------

with app.app_context():
    db.create_all()

    if Product.query.count() == 0:
        products = [
            Product(name="Milk", price=50, image="https://via.placeholder.com/150"),
            Product(name="Bread", price=30, image="https://via.placeholder.com/150"),
            Product(name="Eggs", price=60, image="https://via.placeholder.com/150"),
            Product(name="Rice", price=80, image="https://via.placeholder.com/150"),
        ]
        db.session.add_all(products)
        db.session.commit()

# -------------------- ROUTES --------------------

@app.route("/")
def home():
    if "user_id" not in session:
        return redirect("/login")

    search = request.args.get("search")

    if search:
        products = Product.query.filter(
            Product.name.ilike(f"%{search}%")
        ).all()
    else:
        products = Product.query.all()

    return render_template("index.html", products=products)

@app.route("/register", methods=["GET","POST"])
def register():
    if request.method == "POST":
        username = request.form["username"]
        password = generate_password_hash(request.form["password"])

        user = User(username=username, password=password)
        db.session.add(user)
        db.session.commit()
        return redirect("/login")
    return render_template("register.html")

@app.route("/login", methods=["GET","POST"])
def login():
    if request.method == "POST":
        username = request.form["username"]
        password = request.form["password"]
        user = User.query.filter_by(username=username).first()

        if user and check_password_hash(user.password, password):
            session["user_id"] = user.id
            return redirect("/")
    return render_template("login.html")

@app.route("/add_to_cart/<int:id>")
def add_to_cart(id):
    if "user_id" not in session:
        return redirect("/login")

    existing_item = Cart.query.filter_by(
        user_id=session["user_id"],
        product_id=id
    ).first()

    if existing_item:
        existing_item.quantity += 1
    else:
        new_item = Cart(
            user_id=session["user_id"],
            product_id=id,
            quantity=1
        )
        db.session.add(new_item)

    db.session.commit()
    return redirect("/")

@app.route("/cart")
def cart():
    cart_items = Cart.query.filter_by(user_id=session["user_id"]).all()
    products = []
    total = 0
    for item in cart_items:
        product = Product.query.get(item.product_id)
        products.append(product)
        total += product.price
    return render_template("cart.html", products=products, total=total)

@app.route("/payment", methods=["POST"])
def payment():
    total = request.form["total"]
    order = Order(user_id=session["user_id"], total=total, date=str(datetime.datetime.now()))
    db.session.add(order)
    Cart.query.filter_by(user_id=session["user_id"]).delete()
    db.session.commit()
    return redirect("/orders") 

@app.route("/confirm_payment", methods=["POST"])
def confirm_payment():
    total = int(request.form["total"])

    order = Order(
        user_id=session["user_id"],
        total=total,
        date=str(datetime.datetime.now())
    )

    db.session.add(order)
    Cart.query.filter_by(user_id=session["user_id"]).delete()
    db.session.commit()

    return redirect("/orders")

@app.route("/orders")
def orders():
    orders = Order.query.filter_by(user_id=session["user_id"]).all()
    return render_template("orders.html", orders=orders)

@app.route("/logout")
def logout():
    session.clear()
    return redirect("/login")

@app.route("/admin")
def admin():
    users = User.query.all()
    products = Product.query.all()
    orders = Order.query.all()

    total_revenue = sum(order.total for order in orders)

    return render_template(
        "admin.html",
        users=users,
        products=products,
        orders=orders,
        total_revenue=total_revenue
    )

if __name__ == "__main__":
    app.run(debug=True)